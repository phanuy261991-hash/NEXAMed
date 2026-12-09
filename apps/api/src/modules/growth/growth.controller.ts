import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { getGrowthReferenceCurveQuerySchema, getPatientGrowthQuerySchema, previewGrowthRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { GrowthService } from './growth.service';

/**
 * Tăng trưởng theo chuẩn WHO (gói Nhi N2, docs/DECISIONS.md #332). Số đo cân nặng/chiều cao/vòng đầu là sinh hiệu → dùng chung quyền đọc dữ liệu lâm sàng `encounter.read_clinical`
 * như "Diễn biến" sinh hiệu (#317), KHÔNG thêm quyền mới. Đi theo NGƯỜI BỆNH: mọi chi nhánh của công ty; chỉ đọc.
 */
@Controller('growth')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class GrowthController {
  constructor(private readonly growthService: GrowthService) {}

  /** Số đo của bệnh nhân kèm Z-score, phân vị, nhãn WHO. Ghi nhật ký xem hồ sơ. */
  @Get('by-patient/:patientId')
  @RequirePermission('encounter', 'read_clinical')
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  async getPatientGrowth(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Query() query: unknown, @Req() req: Request) {
    const dto = getPatientGrowthQuerySchema.parse(query);
    return this.growthService.getPatientGrowth(req.user!.tenantId, patientId, dto.useCorrectedAge);
  }

  /** Tính thử Z cho số đo đang nhập (chưa lưu). POST vì số đo không đặt vào URL; không ghi gì. */
  @Post('by-patient/:patientId/preview')
  @HttpCode(200)
  @RequirePermission('encounter', 'read_clinical')
  async previewGrowth(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = previewGrowthRequestSchema.parse(body);
    return this.growthService.previewGrowth(req.user!.tenantId, patientId, dto);
  }

  /** Các đường −3, −2, 0, +2, +3 SD của WHO. Dữ liệu công bố, không có dữ liệu bệnh nhân nên cho trình duyệt nhớ một ngày. */
  @Get('reference-curve')
  @RequirePermission('encounter', 'read_clinical')
  @Header('Cache-Control', 'private, max-age=86400')
  getReferenceCurve(@Query() query: unknown) {
    return this.growthService.getReferenceCurve(getGrowthReferenceCurveQuerySchema.parse(query));
  }
}
