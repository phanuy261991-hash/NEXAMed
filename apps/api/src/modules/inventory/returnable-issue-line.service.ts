import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { computeUnitConversion, DOCTOR_DIRECTORY_PORT, stripVietnameseDiacritics, type DoctorDirectoryPort } from '@nexamed/core';
import type { DataScope, ListReturnableIssueLinesQuery, ListReturnableIssueLinesResponse } from '@nexamed/shared';
import type { Prisma } from '@prisma/client';
import { assertWarehouseInScope, resolveActorDepartmentId } from '../../common/warehouse-scope.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { DrugRepository, type DrugWithDetails } from '../drug/drug.repository';
import { WarehouseRepository } from '../drug/warehouse.repository';
import { StockIssueRepository } from './stock-issue.repository';
import { StockReceiptRepository } from './stock-receipt.repository';

/** Số dòng quét trước khi bỏ các dòng đã trả hết. */
const SCAN = 200;

/** Quy số lượng của dòng nhập ĐÃ LƯU về đơn vị cơ sở. Chuỗi đơn vị có thể đã sửa sau đó, đơn vị lạ thì coi là đơn vị cơ sở. */
export function historicalBaseQuantity(drug: Pick<DrugWithDetails, 'baseUnitCode' | 'units'>, unitCode: string, quantity: number): number {
  if (!drug.baseUnitCode || unitCode === drug.baseUnitCode) return quantity;
  return quantity * (computeUnitConversion(drug.baseUnitCode, drug.units).find((l) => l.unitCode === unitCode)?.factorToBaseUnit ?? 1);
}

const add = (map: Map<string, number>, key: string, quantity: number) => map.set(key, (map.get(key) ?? 0) + quantity);

/** Tìm phiếu xuất gốc cho phiếu nhập hoàn trả (docs/DECISIONS.md #358): đi từ thuốc, lô, nơi nhận; mỗi dòng là một lô của một phiếu xuất còn trả được. */
@Injectable()
export class ReturnableIssueLineService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly stockIssueRepository: StockIssueRepository,
    private readonly stockReceiptRepository: StockReceiptRepository,
    private readonly drugRepository: DrugRepository,
    private readonly warehouseRepository: WarehouseRepository,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
  ) {}

  async list(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, query: ListReturnableIssueLinesQuery): Promise<ListReturnableIssueLinesResponse> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, query.warehouseId);
      if (!warehouse) throw new NotFoundException();
      assertWarehouseInScope(warehouse.departmentId, dataScope, actorDepartmentId);

      const terms = stripVietnameseDiacritics(query.q ?? '').split(/\s+/).filter(Boolean);
      const rows = await this.stockIssueRepository.listReturnableCandidates(tx, tenantId, { warehouseId: query.warehouseId, terms, take: SCAN });
      const issueIds = [...new Set(rows.map((r) => r.issueId))];
      const issued = await this.stockIssueRepository.sumIssuedByIssueAndDrug(tx, tenantId, issueIds);
      const returned = await this.sumReturned(tx, tenantId, issueIds, query.excludeReceiptId);

      const items = rows.flatMap((r) => {
        const drugKey = `${r.issueId}|${r.drugId}`;
        const lotLeft = r.issuedQuantity - (returned.get(`${drugKey}|${r.batchNo ?? ''}`) ?? 0);
        const drugLeft = (issued.get(drugKey) ?? 0) - (returned.get(drugKey) ?? 0);
        const returnableQuantity = Math.min(lotLeft, drugLeft);
        if (returnableQuantity <= 0) return [];
        const { occurredAt, expiryDate, manufactureDate, unitCost, ...rest } = r;
        const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
        return [{ ...rest, occurredAt: occurredAt.toISOString(), expiryDate: day(expiryDate), manufactureDate: day(manufactureDate), unitCost: Number(unitCost), returnableQuantity }];
      });
      return { items: items.slice(0, query.limit), hasMore: items.length > query.limit || rows.length === SCAN };
    });
  }

  /** Số đã trả, khoá `phiếu|thuốc` và `phiếu|thuốc|số lô`, theo đơn vị cơ sở. */
  private async sumReturned(tx: Prisma.TransactionClient, tenantId: string, issueIds: string[], excludeReceiptId: string | undefined): Promise<Map<string, number>> {
    const lines = await this.stockReceiptRepository.listReturnLinesForSourceIssues(tx, tenantId, issueIds, excludeReceiptId);
    const drugs = new Map((await this.drugRepository.findByIdsWithDetails(tx, tenantId, [...new Set(lines.map((l) => l.drugId))])).map((d) => [d.id, d]));
    const totals = new Map<string, number>();
    for (const l of lines) {
      const drug = drugs.get(l.drugId);
      const quantity = drug ? historicalBaseQuantity(drug, l.unitCode, l.quantity) : l.quantity;
      const key = `${l.receipt.sourceIssueId}|${l.drugId}`;
      add(totals, key, quantity);
      add(totals, `${key}|${l.batchNo ?? ''}`, quantity);
    }
    return totals;
  }
}
