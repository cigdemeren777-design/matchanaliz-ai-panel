import { z } from "zod";

export const requestDraft = z.object({
  title: z.string().trim().min(4).max(90),
  message: z.string().trim().min(15).max(1500),
});

export const requestDecision = z.object({
  id: z.string().uuid(),
  status: z.enum(["approved", "declined", "applied"]),
});

export const requestStatuses = {
  pending: "Onay bekliyor",
  approved: "Onaylandı · uygulama bekliyor",
  declined: "Reddedildi",
  applied: "Yayına alındı",
} as const;

export type RequestStatus = keyof typeof requestStatuses;
export type ChangeRequest = z.infer<typeof requestDraft> & {
  id: string;
  authorName: string;
  createdAt: number;
  status: RequestStatus;
};

export const previousStatus = { approved: "pending", declined: "pending", applied: "approved" } as const;

export function lastCompleteHour(now: number) {
  const hour = 3_600_000;
  const end = Math.floor(now / hour) * hour;
  return { start: end - hour, end };
}
