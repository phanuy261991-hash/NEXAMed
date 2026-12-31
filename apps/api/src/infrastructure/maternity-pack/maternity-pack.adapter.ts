import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { MaternityCoverContext, MaternityCoverLine, MaternityPackPort } from '@nexamed/core';
import { MaternityPackCoverageService } from '../../modules/maternity-pack/maternity-pack-coverage.service';
import { MaternityPackPaymentService } from '../../modules/maternity-pack/maternity-pack-payment.service';

type Tx = Prisma.TransactionClient;

/** Adapter của `MaternityPackPort`: chạy trong ĐÚNG transaction của nơi gọi, không tự mở transaction. */
@Injectable()
export class MaternityPackAdapter implements MaternityPackPort {
  constructor(
    private readonly payments: MaternityPackPaymentService,
    private readonly coverage: MaternityPackCoverageService,
  ) {}

  onPaid = (tx: unknown, tenantId: string, packId: string, paidAt: Date, actorId: string) => this.payments.onPaid(tx as Tx, tenantId, packId, paidAt, actorId);
  onPaymentReverted = (tx: unknown, tenantId: string, packId: string, actorId: string) => this.payments.onPaymentReverted(tx as Tx, tenantId, packId, actorId);
  onChangePaid = (tx: unknown, tenantId: string, changeId: string, paidAt: Date, actorId: string) => this.payments.onChangePaid(tx as Tx, tenantId, changeId, paidAt, actorId);
  onChangePaymentReverted = (tx: unknown, tenantId: string, changeId: string, actorId: string) => this.payments.onChangePaymentReverted(tx as Tx, tenantId, changeId, actorId);
  cover = (tx: unknown, ctx: MaternityCoverContext, lines: readonly MaternityCoverLine[]) => this.coverage.cover(tx as Tx, ctx, lines);
  releaseSources = (tx: unknown, tenantId: string, sourceIds: readonly string[], actorId: string) => this.coverage.releaseSources(tx as Tx, tenantId, sourceIds, actorId);
  releaseCancelledEncounter = (tx: unknown, tenantId: string, encounterId: string, actorId: string) => this.coverage.releaseCancelledEncounter(tx as Tx, tenantId, encounterId, actorId);
  listCovered = (tx: unknown, tenantId: string, encounterId: string) => this.coverage.listCovered(tx as Tx, tenantId, encounterId);
}
