import { z } from "zod";

export const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, "O PIN deve conter de 4 a 6 dígitos numéricos.");

export const setupSchema = z.object({
  adminName: z.string().trim().min(2, "Informe seu nome.").max(60),
  pin: pinSchema,
  petName: z.string().trim().min(1).max(60).default("Maya"),
  breed: z.string().trim().max(80).optional().default(""),
  birthDate: z.string().trim().max(20).optional().default(""),
});

export const loginSchema = z.object({
  name: z.string().trim().min(1, "Informe seu nome.").max(60),
  pin: pinSchema,
});

export const durationBuckets = ["< 1 min", "1-2 min", "2-5 min", "> 5 min"] as const;
export const seizureTypes = ["generalizada", "focal", "atipica"] as const;

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "Informe uma URL iniciando com http:// ou https://");

export const seizureInputSchema = z.object({
  occurred_at: z.string().trim().min(10, "Informe data e hora da crise."),
  duration_bucket: z.enum(durationBuckets),
  duration_minutes: z.number().min(0).max(240).nullable().optional(),
  seizure_type: z.enum(seizureTypes),
  signs: z.array(z.string().trim().max(60)).max(20).default([]),
  triggers: z.array(z.string().trim().max(60)).max(20).default([]),
  pre_ictal: z.string().trim().max(1000).optional().default(""),
  post_ictal: z.string().trim().max(1000).optional().default(""),
  recovery_minutes: z.number().int().min(0).max(1440).nullable().optional(),
  rescue_given: z.boolean().default(false),
  rescue_details: z.string().trim().max(400).optional().default(""),
  video_url: optionalUrl.optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1, "Nome é obrigatório.").max(60),
  breed: z.string().trim().max(80).default(""),
  birth_date: z.string().trim().max(20).default(""),
  allergies: z.string().trim().max(500).default(""),
  vet_name: z.string().trim().max(100).default(""),
  vet_phone: z.string().trim().max(40).default(""),
  clinic_24h_name: z.string().trim().max(100).default(""),
  clinic_24h_phone: z.string().trim().max(40).default(""),
  rescue_protocol: z.string().trim().max(1500).default(""),
  notes: z.string().trim().max(1500).default(""),
});

export const weightInputSchema = z.object({
  weight_kg: z.number().positive("Peso deve ser maior que zero.").max(150),
  measured_at: z.string().trim().min(8),
  notes: z.string().trim().max(400).optional().default(""),
});

export const reminderTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido. Use o formato HH:MM (ex.: 08:00).");

export const medicationInputSchema = z.object({
  name: z.string().trim().min(2, "Nome da medicação é obrigatório.").max(100),
  dosage: z.string().trim().min(1, "Informe a dosagem.").max(100),
  schedule_text: z.string().trim().max(200).optional().default(""),
  reminder_times: z.array(reminderTimeSchema).max(8).optional().default([]),
  notes: z.string().trim().max(600).optional().default(""),
  started_at: z.string().trim().min(8),
  reason: z.string().trim().max(400).optional().default(""),
});

export const medicationBatchSchema = z.object({
  batchId: z.string().trim().min(8, "Identificador de lote inválido.").max(80),
  medications: z.array(medicationInputSchema).min(1, "Informe ao menos uma medicação.").max(20),
});

export const medicationAdjustSchema = z.object({
  change_type: z.enum(["aumento", "reducao", "troca", "suspensao", "ajuste"]),
  new_dosage: z.string().trim().max(100).default(""),
  schedule_text: z.string().trim().max(200).optional(),
  reminder_times: z.array(reminderTimeSchema).max(8).optional(),
  notes: z.string().trim().max(600).optional(),
  reason: z.string().trim().max(400).optional().default(""),
  changed_at: z.string().trim().min(8),
});

export const medicationRemindersSchema = z.object({
  reminder_times: z.array(reminderTimeSchema).max(8),
});

export const vetShareCreateSchema = z.object({
  label: z.string().trim().max(80).optional().default(""),
  from: z.string().trim().max(20).optional().default(""),
  to: z.string().trim().max(20).optional().default(""),
  includeWeights: z.boolean().optional().default(true),
  includeExams: z.boolean().optional().default(true),
  expiresInDays: z.number().int().min(1).max(30).optional().default(7),
});

export const examInputSchema = z.object({
  event_date: z.string().trim().min(8),
  kind: z.enum(["consulta", "exame_sangue", "dosagem_serica", "imagem", "outro"]),
  title: z.string().trim().min(2, "Informe o título.").max(140),
  vet_notes: z.string().trim().max(2000).optional().default(""),
  file_url: optionalUrl.optional().default(""),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2, "Nome deve ter ao menos 2 caracteres.").max(60),
  pin: pinSchema,
  role: z.enum(["admin", "family"]).default("family"),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  role: z.enum(["admin", "family"]).optional(),
  active: z.boolean().optional(),
  pin: pinSchema.optional(),
});
