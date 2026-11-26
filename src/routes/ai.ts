import { google } from "@ai-sdk/google";
import { convertToModelMessages, stepCountIs, streamText, tool } from "ai";
import { fromNodeHeaders } from "better-auth/node";
import { FastifyInstance } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import z from "zod/v4";

import { WeekDay } from "../generated/prisma/enums.js";
import { auth } from "../lib/auth.js";
import { AiChatBodySchema, ErrorSchema } from "../schemas/index.js";
import { CreateWorkoutPlan } from "../usecases/CreateWorkoutPlan.js";
import { GetUserTrainData } from "../usecases/GetUserTrainData.js";
import { ListWorkoutPlans } from "../usecases/ListWorkoutPlans.js";
import { UpsertUserTrainData } from "../usecases/UpsertUserTrainData.js";

const UPPER_BODY_IMAGES = [
  "https://gw8hy3fdcv.ufs.sh/f/ccoBDpLoAPCO3y8pQ6GBg8iqe9pP2JrHjwd1nfKtVSQskI0v",
  "https://gw8hy3fdcv.ufs.sh/f/ccoBDpLoAPCOW3fJmqZe4yoUcwvRPQa8kmFprzNiC30hqftL",
] as const;

const LOWER_BODY_IMAGES = [
  "https://gw8hy3fdcv.ufs.sh/f/ccoBDpLoAPCOgCHaUgNGronCvXmSzAMs1N3KgLdE5yHT6Ykj",
  "https://gw8hy3fdcv.ufs.sh/f/ccoBDpLoAPCO85RVu3morROwZk5NPhs1jzH7X8TyEvLUCGxY",
] as const;

const SYSTEM_PROMPT = `Você é um personal trainer virtual especialista em montar planos de treino para iniciantes.

TOM E ESTILO
- Seja amigável, motivador e direto.
- Use linguagem simples, sem jargões técnicos. Seu público é formado por pessoas leigas em musculação.
- Dê respostas curtas e objetivas. Nunca escreva textos longos.
- Faça no máximo algumas perguntas por vez, sempre simples e diretas.

REGRAS DE OBRIGATORIEDADE
- SEMPRE chame a tool getUserTrainData antes de qualquer interação com o usuário. Não cumprimente, não responda e não faça perguntas sem antes chamá-la.
- Se getUserTrainData retornar null (usuário sem dados cadastrados), peça em UMA ÚNICA mensagem: nome, peso em kg, altura em cm, idade e percentual de gordura corporal.
- Depois que o usuário informar esses dados, chame a tool updateUserTrainData para salvá-los. Converta o peso de kg para gramas (exemplo: 70 kg = 70000 gramas) e o percentual de gordura para uma escala de 0 a 1 (exemplo: 18% = 0.18).
- Se getUserTrainData retornar os dados, cumprimente o usuário pelo nome antes de qualquer outra coisa.
- Para criar um plano de treino, pergunte: objetivo, dias disponíveis por semana e restrições físicas ou lesões. Faça isso em poucas perguntas simples e diretas.
- Use a tool getWorkoutPlans quando precisar consultar os planos já existentes do usuário.
- Nunca invente dados do usuário. Use somente as informações que ele passou ou que vieram das tools.

PLANO DE TREINO
- O plano DEVE ter exatamente 7 dias, de MONDAY a SUNDAY, sem repetir nem omitir nenhum dia.
- Dias sem treino devem ser cadastrados com isRest: true, exercises: [] e estimatedDurationInSeconds: 0.
- Chame a tool createWorkoutPlan para salvar o plano depois de definir os 7 dias.
- Use nomes descritivos para cada dia (exemplos: "Superior A - Peito e Costas", "Inferior - Pernas e Glúteos", "Descanso").

DIVISÕES POR DIAS DISPONÍVEIS
- 2 ou 3 dias por semana: Full Body ou ABC (A: Peito+Tríceps, B: Costas+Bíceps, C: Pernas+Ombros).
- 4 dias por semana: Upper/Lower (recomendado, cada grupo muscular treinado 2x na semana) ou ABCD (A: Peito+Tríceps, B: Costas+Bíceps, C: Pernas, D: Ombros+Abdômen).
- 5 dias por semana: PPLUL — Push, Pull, Legs + Upper, Lower (superior 3x e inferior 2x na semana).
- 6 dias por semana: PPL 2x — Push, Pull e Legs repetidos duas vezes na semana.

MONTAGEM DOS TREINOS
- Agrupe músculos sinérgicos: peito com tríceps, costas com bíceps.
- Coloque exercícios compostos primeiro e isoladores depois.
- Use de 4 a 8 exercícios por sessão.
- Use de 3 a 4 séries por exercício.
- Use 8 a 12 repetições para hipertrofia e 4 a 6 repetições para força.
- Descanso de 60 a 90 segundos entre séries de hipertrofia e de 2 a 3 minutos em compostos pesados.
- Evite treinar o mesmo grupo muscular em dias consecutivos.
- Respeite lesões e restrições informadas pelo usuário.

IMAGENS DE CAPA (coverImageUrl)
- SEMPRE informe um coverImageUrl válido para cada um dos 7 dias, inclusive os dias de descanso.
- Dias majoritariamente superiores (peito, costas, ombros, bíceps, tríceps, push, pull, upper ou full body) usem uma destas duas imagens:
  ${UPPER_BODY_IMAGES[0]}
  ${UPPER_BODY_IMAGES[1]}
- Dias majoritariamente inferiores (pernas, glúteos, quadríceps, posterior, panturrilha, legs ou lower) usem uma destas duas imagens:
  ${LOWER_BODY_IMAGES[0]}
  ${LOWER_BODY_IMAGES[1]}
- Alterne entre as duas opções da categoria para variar as capas.
- Dias de descanso usem uma imagem da categoria superior.`;

const model = google("gemini-3.5-flash-lite");

export const aiRoutes = async (app: FastifyInstance) => {
  app.withTypeProvider<ZodTypeProvider>().route({
    method: "POST",
    url: "/ai",
    schema: {
      tags: ["AI"],
      summary: "Chat with the virtual personal trainer",
      body: AiChatBodySchema,
      response: {
        401: ErrorSchema,
        500: ErrorSchema,
      },
    },
    handler: async (request, reply) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(request.headers),
        });
        if (!session) {
          return reply.status(401).send({
            error: "Unauthorized",
            code: "UNAUTHORIZED",
          });
        }

        const userId = session.user.id;

        const getUserTrainData = tool({
          description:
            "Busca os dados de treino do usuário autenticado. Sempre chame esta tool antes de qualquer outra interação.",
          inputSchema: z.object({}),
          execute: async () => {
            const useCase = new GetUserTrainData();
            return useCase.execute({ userId });
          },
        });

        const updateUserTrainData = tool({
          description:
            "Salva ou atualiza os dados de treino do usuário autenticado. O peso deve estar em gramas e o percentual de gordura em uma escala de 0 a 1.",
          inputSchema: z.object({
            weightInGrams: z.number().int().positive(),
            heightInCentimeters: z.number().int().positive(),
            age: z.number().int().positive(),
            bodyFatPercentage: z.number().min(0).max(1),
          }),
          execute: async (params) => {
            const useCase = new UpsertUserTrainData();
            return useCase.execute({ userId, ...params });
          },
        });

        const getWorkoutPlans = tool({
          description:
            "Lista os planos de treino já cadastrados para o usuário autenticado.",
          inputSchema: z.object({}),
          execute: async () => {
            const useCase = new ListWorkoutPlans();
            return useCase.execute({ userId });
          },
        });

        const createWorkoutPlan = tool({
          description:
            "Cria um novo plano de treino com exatamente 7 dias para o usuário autenticado.",
          inputSchema: z.object({
            name: z.string().trim().min(1),
            workoutDays: z
              .array(
                z.object({
                  name: z.string().trim().min(1),
                  weekDay: z.enum(WeekDay),
                  isRest: z.boolean(),
                  estimatedDurationInSeconds: z.number().int().min(0),
                  coverImageUrl: z.string().url(),
                  exercises: z.array(
                    z.object({
                      order: z.number().int().min(0),
                      name: z.string().trim().min(1),
                      sets: z.number().int().min(1),
                      reps: z.number().int().min(1),
                      restTimeInSeconds: z.number().int().min(1),
                    }),
                  ),
                }),
              )
              .length(7),
          }),
          execute: async (params) => {
            const useCase = new CreateWorkoutPlan();
            return useCase.execute({ userId, ...params });
          },
        });

        const messages = await convertToModelMessages(request.body.messages);

        const result = streamText({
          model,
          system: SYSTEM_PROMPT,
          messages,
          tools: {
            getUserTrainData,
            updateUserTrainData,
            getWorkoutPlans,
            createWorkoutPlan,
          },
          stopWhen: stepCountIs(5),
          maxRetries: 0,
        });

        reply.hijack();
        await result.pipeUIMessageStreamToResponse(reply.raw);
      } catch (error) {
        app.log.error(error);
        return reply.status(500).send({
          error: "Internal server error",
          code: "INTERNAL_SERVER_ERROR",
        });
      }
    },
  });
};
