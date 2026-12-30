import type { Request } from 'express';
import { getVietnamDateString } from '@nexamed/core';
import { requireBranchId } from '../../common/branch-context';
import { extractRequestMeta, type RequestMeta } from '../../common/request-meta';

export interface GynActor {
  tenantId: string;
  branchId: string;
  userId: string;
  meta: RequestMeta;
}
export const gynActorOf = (req: Request): GynActor => ({ tenantId: req.user!.tenantId, branchId: requireBranchId(req.user!), userId: req.user!.userId, meta: extractRequestMeta(req) });

/** Đồng hồ máy trạm có thể nhanh hơn máy chủ vài phút. */
export const CLOCK_SKEW_MS = 5 * 60_000;
export const toDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
export const toDay = (value: Date): string => value.toISOString().slice(0, 10);
export const dayOrNull = (value: Date | null): string | null => value && toDay(value);
export const dayOf = (instant: string): string => getVietnamDateString(new Date(instant));
export const addDays = (day: string, days: number): string => toDay(new Date(toDate(day).getTime() + days * 86_400_000));
