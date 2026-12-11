/**
 * Nhãn tiếng Việt cho `audit_log.action` — "Nhật ký hoạt động" (S5-05, ADM-03). Hàm thuần, dùng
 * chung cả `apps/api` (dựng `actionLabel` trong response) lẫn `apps/web` (không có sẵn nếu chỉ đặt
 * ở `packages/core` — ESLint chặn `apps/web` import `@nexamed/core`, xem `.claude/docs/
 * coding-standards.md` mục "Hiệu suất"). Action lạ (chưa map) fallback trả về nguyên văn thay vì
 * throw, vì đây là màn hình hiển thị chứ không phải validate dữ liệu.
 *
 * Danh sách khảo sát từ toàn bộ lời gọi `writeAuditLog(...)` trong `apps/api/src` tính tới S5-05 —
 * action mới thêm sau này CHỈ cần bổ sung 1 dòng ở đây, không đổi gì khác.
 */
const ACTION_LABELS: Record<string, string> = {
  // encounter (apps/api/src/modules/encounter/encounter.service.ts)
  'encounter.consultation_started': 'Bắt đầu khám',
  'encounter.cancelled': 'Huỷ lượt khám',
  'encounter.released': 'Trả về hàng chờ',
  'encounter.diagnosis_saved': 'Lưu chẩn đoán',
  'encounter.clinical_note_saved': 'Lưu ghi chú khám',
  'encounter.completed': 'Hoàn tất khám',
  'encounter.registered_direct': 'Tiếp nhận trực tiếp',
  'encounter.checked_in': 'Check-in',
  'diagnosis.amended': 'Đính chính chẩn đoán',
  'clinical_note.amended': 'Đính chính ghi chú khám',
  'prescription.items_saved': 'Lưu đơn thuốc',
  'prescription.signed': 'Ký đơn thuốc',
  'prescription.signed_with_warnings': 'Ký đơn thuốc (có cảnh báo)',
  'prescription.printed': 'In đơn thuốc',
  'prescription.warning_acknowledged': 'Bỏ qua cảnh báo đơn thuốc',
  'prescription.warning_restored': 'Bật lại cảnh báo đơn thuốc',
  'prescription.amended': 'Đính chính đơn thuốc',

  // clinic (clinic-settings.service.ts, clinic-profile.service.ts)
  'clinic_settings.updated': 'Sửa cấu hình phòng khám',
  'clinic_profile.updated': 'Sửa thông tin phòng khám',
  'clinic_profile.logo_updated': 'Đổi logo phòng khám',
  'clinic_profile.print_logo_updated': 'Đổi logo bản in',

  // billing (invoice.service.ts, reception.service.ts)
  'invoice.created': 'Tạo phiếu thu',
  'invoice.paid': 'Đánh dấu đã thu',
  'invoice.payment_reverted': 'Đánh dấu chưa thu',
  'invoice.refunded': 'Hoàn tiền',
  'invoice.partial_refunded': 'Hoàn tiền một phần (trả thuốc)',
  // "Khách không làm dịch vụ" (docs/DECISIONS.md #280) — 2 nhãn cho 2 nhánh của CÙNG một thao tác ở
  // quầy: phiếu chưa thu thì gỡ dòng, phiếu đã thu thì hoàn tiền. Tách nhãn để đọc nhật ký biết ngay
  // lần đó có tiền ra khỏi két hay không.
  'invoice.service_declined': 'Khách không làm dịch vụ (gỡ khỏi phiếu)',
  'invoice.service_declined_refunded': 'Khách không làm dịch vụ (hoàn tiền)',
  'invoice.draft_saved': 'Lưu nháp phiếu thu',
  'invoice.printed': 'In phiếu thu',
  'invoice.cancelled': 'Huỷ phiếu thu',

  // reception (reception.service.ts)
  'vital_sign.created': 'Nhập sinh hiệu',
  'appointment.checked_in': 'Check-in từ lịch hẹn',

  // auth (auth.service.ts)
  'auth.login_success': 'Đăng nhập thành công',
  'auth.login_failed': 'Đăng nhập thất bại',
  'auth.account_locked_permanently': 'Tài khoản bị khoá vĩnh viễn do đăng nhập sai nhiều lần',
  'auth.account_unlocked_by_trusted_device': 'Tài khoản được mở khoá nhờ đăng nhập đúng từ máy quen',
  'auth.refresh_reuse_detected': 'Phát hiện dùng lại refresh token (thu hồi phiên)',
  'auth.logout': 'Đăng xuất',
  'auth.password_changed': 'Đổi mật khẩu',
  'auth.branch_switched': 'Đổi chi nhánh làm việc',
  'branch.created': 'Thêm chi nhánh',
  'branch.updated': 'Sửa chi nhánh',
  'branch.deactivated': 'Ngưng chi nhánh',
  'branch.reactivated': 'Khôi phục chi nhánh',
  'branch.specialty_changed': 'Đổi loại phòng khám của chi nhánh',
  'user_account.branches_updated': 'Đổi chi nhánh làm việc của tài khoản',
  'encounter.history_viewed_cross_branch': 'Xem lịch sử khám ở chi nhánh khác',
  'encounter.prescription_printed_with_national_id': 'In đơn thuốc có số CCCD bệnh nhân',

  // Xoay khoá mã hoá hệ thống (db:rotate-encryption-key, #262) — ghi mã kiểm khoá cũ/mới, không bao giờ ghi khoá.
  'system.encryption_key_rotated': 'Xoay khoá mã hoá hệ thống',

  // user-account (user-account.service.ts)
  'user_account.created': 'Tạo tài khoản',
  'user_account.updated': 'Sửa tài khoản',
  'user_account.role_changed': 'Đổi vai trò',
  'user_account.password_reset': 'Đặt lại mật khẩu',
  'user_account.unlocked': 'Mở khoá tài khoản',
  'user_account.signature_updated': 'Cập nhật chữ ký',
  'user_account.self_updated': 'Tự sửa hồ sơ cá nhân',

  // reference-catalog / allergen / allergen-group
  'reference_catalog.created': 'Thêm danh mục',
  'reference_catalog.updated': 'Sửa danh mục',
  'reference_catalog.reactivated': 'Kích hoạt lại danh mục',
  'reference_catalog.deactivated': 'Ẩn danh mục',
  'allergen.created': 'Thêm dị nguyên',
  'allergen.updated': 'Sửa dị nguyên',
  'allergen.reactivated': 'Kích hoạt lại dị nguyên',
  'allergen.deactivated': 'Ẩn dị nguyên',
  'allergen_group.created': 'Thêm nhóm dị nguyên',
  'allergen_group.updated': 'Sửa nhóm dị nguyên',
  'allergen_group.reactivated': 'Kích hoạt lại nhóm dị nguyên',
  'allergen_group.deactivated': 'Ẩn nhóm dị nguyên',

  // department / department-type
  'department.created': 'Thêm Khoa/Phòng',
  'department.updated': 'Sửa Khoa/Phòng',
  'department_type.created': 'Thêm loại Khoa/Phòng',
  'department_type.updated': 'Sửa loại Khoa/Phòng',

  // role
  'role.created': 'Tạo vai trò',
  'role.renamed': 'Đổi tên vai trò',
  'role.hidden': 'Ẩn vai trò',
  'role_permission.updated': 'Sửa ma trận phân quyền',

  // room / floor / exam-station
  'room.created': 'Thêm phòng',
  'room.updated': 'Sửa phòng',
  'floor.created': 'Thêm tầng',
  'floor.updated': 'Sửa tầng',
  'exam_station.created': 'Thêm bàn khám',
  'exam_station.updated': 'Sửa bàn khám',

  // appointment
  'appointment.created': 'Đặt lịch hẹn',
  'appointment.cancelled': 'Huỷ lịch hẹn',
  'appointment.updated': 'Sửa lịch hẹn',
  'appointment.rescheduled': 'Dời lịch hẹn',
  // 1 action DUY NHẤT cho cả đánh dấu thủ công lẫn tự động (job nền, #092/#093) — phân biệt qua
  // `noShowAutoMarked` trong dữ liệu, không phải action riêng. 2 khoá cũ ở đây (`marked_no_show`/
  // `auto_no_show`) chưa từng khớp action thật nào trong code — sửa lại đúng #109.
  'appointment.no_show': 'Đánh dấu không đến',
  // #323: mở đủ thông tin lịch do người khác tạo để tiếp nhận (vai trò chỉ xem lịch do mình tạo).
  'appointment.revealed': 'Mở thông tin lịch hẹn để tiếp nhận',

  // patient
  'patient.created': 'Tạo hồ sơ bệnh nhân',
  'patient.updated': 'Sửa hồ sơ bệnh nhân',
  'patient.imported': 'Nhập hồ sơ bệnh nhân từ Excel',
  'patient.photo_updated': 'Đổi ảnh đại diện',
  'patient.merged': 'Gộp hồ sơ trùng',
  'patient.viewed': 'Xem hồ sơ bệnh nhân',
  'patient.medical_record_exported': 'Xuất bệnh án PDF',
  'encounter.medical_record_exported': 'In bộ hồ sơ bệnh án của một lượt khám',
  // thẻ BHYT (S2-04, #243) — nhật ký không ghi số thẻ
  'insurance_card.created': 'Thêm thẻ BHYT',
  'insurance_card.updated': 'Sửa thẻ BHYT',
  'insurance_card.removed': 'Xoá thẻ BHYT',
  'insurance_card.photo_updated': 'Đổi ảnh thẻ BHYT',
  // Tiền sử sinh (gói Nhi N1, #330) — nhật ký chỉ ghi tên trường đổi, không ghi giá trị
  'patient_birth_history.created': 'Ghi tiền sử sinh',
  'patient_birth_history.updated': 'Sửa tiền sử sinh',
  // Hình ảnh & Tài liệu của bệnh nhân (#299) — nhật ký không ghi tên tệp
  'patient_document.uploaded': 'Tải lên hình ảnh, tài liệu bệnh nhân',
  'patient_document.updated': 'Sửa thông tin hình ảnh, tài liệu bệnh nhân',
  'patient_document.removed': 'Xoá hình ảnh, tài liệu bệnh nhân',
  'patient_document_folder.created': 'Tạo thư mục hình ảnh, tài liệu',
  'patient_document_folder.renamed': 'Đổi tên thư mục hình ảnh, tài liệu',
  'patient_document_folder.removed': 'Xoá thư mục hình ảnh, tài liệu',
  'encounter.viewed': 'Xem hồ sơ khám',

  // drug
  'drug.created': 'Thêm thuốc',
  'drug.updated': 'Sửa thuốc',
  'drug.imported': 'Nhập thuốc & vật tư từ Excel',
  'drug.dose_control_imported': 'Cập nhật quy tắc liều của thuốc từ Excel',
  'drug.exported': 'Xuất thuốc & vật tư ra Excel',
  'system_backup.config_updated': 'Sửa cấu hình sao lưu dữ liệu',
  'system_backup.run_requested': 'Yêu cầu sao lưu dữ liệu ngay',
  'print_template.created': 'Thêm bản mẫu in',
  'print_template.updated': 'Sửa bản mẫu in',
  'print_template.deleted': 'Xoá bản mẫu in',
  'print_template.quick_setup': 'Thiết lập nhanh mẫu in',
  'technical_service.created': 'Thêm dịch vụ kỹ thuật',
  'technical_service.updated': 'Sửa dịch vụ kỹ thuật',
  'technical_service.imported': 'Nhập dịch vụ kỹ thuật từ Excel',
  'technical_service.exported': 'Xuất dịch vụ kỹ thuật ra Excel',
  'technical_service.partner_prices_imported': 'Nhập giá trả đối tác từ Excel',
  'technical_service.partner_prices_exported': 'Xuất giá trả đối tác ra Excel',
  'lab_indicator.created': 'Thêm chỉ số xét nghiệm',
  'lab_indicator.updated': 'Sửa chỉ số xét nghiệm',
  'result_template.created': 'Thêm mẫu kết quả',
  'result_template.updated': 'Sửa mẫu kết quả',
  'service_package.created': 'Thêm gói dịch vụ',
  'service_package.updated': 'Sửa gói dịch vụ',
  'price_list.created': 'Tạo bảng giá',
  'price_list.updated': 'Sửa bảng giá',
  'price_list.stopped': 'Ngừng bảng giá',
  'price_list.resumed': 'Áp dụng lại bảng giá',
  'price_list.exported': 'Xuất bảng giá ra Excel',
  'price_list.items_imported': 'Nhập mặt hàng vào bảng giá từ Excel',
  'clinical_order.saved': 'Lưu chỉ định cận lâm sàng',
  'clinical_order.printed': 'In phiếu chỉ định cận lâm sàng',
  'paraclinical.started': 'Lấy mẫu / gọi vào phòng thực hiện cận lâm sàng',
  // "Gửi mẫu đối tác" (#291)
  'lab_partner_dispatch.created': 'Gửi mẫu xét nghiệm cho đối tác',
  'lab_partner_dispatch.received': 'Nhận kết quả xét nghiệm từ đối tác',
  'lab_partner_dispatch.rejected': 'Đối tác không nhận mẫu xét nghiệm',
  'lab_partner_dispatch.approved': 'Duyệt kết quả xét nghiệm của đối tác',
  'lab_partner_dispatch.returned': 'Trả kết quả đối tác lại cho kỹ thuật viên',
  'lab_partner_dispatch.indicators_saved': 'Nhập chỉ số kết quả đối tác từ PDF',
  'patient_progress.printed': 'In biểu đồ diễn biến chỉ số / sinh hiệu của bệnh nhân',
  'specimen_tube.created': 'Tạo ống mẫu xét nghiệm (sinh mã ống)',
  'specimen_tube.split': 'Tách xét nghiệm sang ống mẫu riêng',
  'specimen_tube.printed': 'In tem ống mẫu xét nghiệm',
  'specimen_tube.collected': 'Xác nhận đã lấy mẫu xét nghiệm',
  'specimen_tube.uncollected': 'Huỷ xác nhận đã lấy mẫu xét nghiệm',
  'specimen_tube.recollected': 'Huỷ ống mẫu và lấy lại mẫu',
  'paraclinical_result.saved': 'Lưu nháp kết quả cận lâm sàng',
  'paraclinical_result.submitted': 'Gửi duyệt kết quả cận lâm sàng',
  'paraclinical_result.approved': 'Duyệt và trả kết quả cận lâm sàng',
  'paraclinical_result.viewed': 'Xem kết quả cận lâm sàng',
  'paraclinical_result.amendment_started': 'Đề nghị đính chính kết quả cận lâm sàng đã duyệt',
  'paraclinical_result.amendment_cancelled': 'Huỷ đính chính kết quả cận lâm sàng (khôi phục bản đã duyệt)',
  'paraclinical_result.amended': 'Duyệt bản đính chính kết quả cận lâm sàng',
  'paraclinical_result.printed': 'In phiếu kết quả cận lâm sàng',
  'paraclinical_result.image_added': 'Thêm ảnh đính kèm kết quả cận lâm sàng',
  'paraclinical_result.image_removed': 'Gỡ ảnh đính kèm kết quả cận lâm sàng',
  'paraclinical_result.dicom_added': 'Đính tệp DICOM vào kết quả cận lâm sàng',

  // Bổ sung rà soát log (2026-10-07): các action dưới đây đã ghi audit từ trước nhưng thiếu nhãn tiếng Việt
  // (hiện nguyên văn dạng kỹ thuật ở màn Nhật ký). Test `audit-labels-coverage.spec.ts` chặn tái diễn.
  'clinical_order.viewed': 'Xem phiếu chỉ định cận lâm sàng',
  'stock_receipt.viewed': 'Xem phiếu nhập kho',
  'stock_receipt.created': 'Lập phiếu nhập kho',
  'stock_receipt.updated': 'Sửa phiếu nhập kho',
  'stock_receipt.approved': 'Duyệt phiếu nhập kho',
  'stock_receipt.rejected': 'Từ chối phiếu nhập kho',
  'stock_receipt.voided': 'Huỷ phiếu nhập kho',
  'stock_issue.viewed': 'Xem phiếu xuất kho',
  'stock_issue.created': 'Lập phiếu xuất kho',
  'stock_issue.updated': 'Sửa phiếu xuất kho',
  'stock_issue.approved': 'Duyệt phiếu xuất kho',
  'stock_issue.rejected': 'Từ chối phiếu xuất kho',
  'stock_issue.voided': 'Huỷ phiếu xuất kho',
  // Chi phí vật tư theo dịch vụ (#297 GĐ4)
  'service_consumption.recorded': 'Ghi vật tư tiêu hao theo dịch vụ',
  'service_consumption.reversed': 'Đảo phiếu tiêu hao vật tư và hoàn kho',
  'service_consumption.exported': 'Xuất báo cáo Chi phí vật tư theo dịch vụ ra Excel',
  'service_consumption_norm.updated': 'Sửa định mức vật tư tiêu hao của dịch vụ',
  'stock_count.viewed': 'Xem phiếu kiểm kê',
  'stock_count.created': 'Lập phiếu kiểm kê',
  'stock_count.updated': 'Sửa phiếu kiểm kê',
  'stock_count.approved': 'Duyệt phiếu kiểm kê',
  'stock_count.rejected': 'Từ chối phiếu kiểm kê',
  'stock_transfer.viewed': 'Xem phiếu điều chuyển kho',
  'stock_transfer.created': 'Lập phiếu điều chuyển kho',
  'stock_transfer.updated': 'Sửa phiếu điều chuyển kho',
  'stock_transfer.shipped': 'Duyệt xuất điều chuyển kho',
  'stock_transfer.received': 'Kiểm nhận hàng điều chuyển',
  'stock_transfer.receive_rejected': 'Từ chối nhận hàng điều chuyển',
  'stock_transfer.return_confirmed': 'Xác nhận nhận lại hàng điều chuyển bị từ chối',
  'stock_transfer.variance_resolved': 'Xử lý chênh lệch hàng điều chuyển',
  'stock_transfer.rejected': 'Từ chối phiếu điều chuyển kho',
  // Yêu cầu cấp hàng (docs/DECISIONS.md #298).
  'stock_request.viewed': 'Xem phiếu yêu cầu cấp hàng',
  'stock_request.created': 'Lập phiếu yêu cầu cấp hàng',
  'stock_request.updated': 'Sửa phiếu yêu cầu cấp hàng',
  'stock_request.submitted': 'Gửi phiếu yêu cầu cấp hàng',
  'stock_request.cancelled': 'Huỷ phiếu yêu cầu cấp hàng',
  'stock_request.accepted': 'Tiếp nhận phiếu yêu cầu cấp hàng',
  'stock_request.rejected': 'Từ chối phiếu yêu cầu cấp hàng',
  'stock_request.allocated': 'Cấp hàng theo phiếu yêu cầu (tạo phiếu điều chuyển)',
  'stock_request.escalated': 'Xin phần thiếu lên cấp trên',
  'stock_request.note_updated': 'Cập nhật ghi chú/mức khẩn phiếu yêu cầu cấp hàng',
  'stock_request.lines_added': 'Thêm mặt hàng vào phiếu yêu cầu cấp hàng',
  'stock_request.lines_withdrawn': 'Rút mặt hàng khỏi phiếu yêu cầu cấp hàng',
  'stock_request.update_acknowledged': 'Đã xem cập nhật phiếu yêu cầu cấp hàng',
  'stock_request.exported': 'Xuất danh sách phiếu yêu cầu cấp hàng ra Excel',
  'stock_request.withdraw_requested': 'Gửi yêu cầu rút dòng chờ hàng về (đơn đã đặt NCC)',
  'stock_request.withdraw_request_resolved': 'Xử lý yêu cầu rút dòng chờ hàng về',
  // Đơn đặt hàng NCC (docs/DECISIONS.md #298 giai đoạn 2).
  'purchase_order.viewed': 'Xem đơn đặt hàng NCC',
  'purchase_order.created': 'Lập đơn đặt hàng NCC',
  'purchase_order.updated': 'Sửa đơn đặt hàng NCC',
  'purchase_order.submitted': 'Gửi duyệt đơn đặt hàng NCC',
  'purchase_order.approved': 'Duyệt đơn đặt hàng NCC',
  'purchase_order.rejected': 'Từ chối đơn đặt hàng NCC',
  'purchase_order.ordered': 'Gửi đơn đặt hàng cho nhà cung cấp',
  'purchase_order.closed': 'Đóng đơn đặt hàng NCC (nhận thiếu)',
  'purchase_order.cancelled': 'Huỷ đơn đặt hàng NCC',
  'purchase_order.receipt_synced': 'Cập nhật trạng thái đơn đặt hàng theo phiếu nhập kho',
  'purchase_order.exported': 'Xuất danh sách đơn đặt hàng NCC ra Excel',
  'stock_ledger_report.exported': 'Xuất báo cáo Nhập-Xuất-Tồn ra Excel',
  'software_update.checked': 'Kiểm tra cập nhật phần mềm',
  'supplier.created': 'Thêm nhà cung cấp',
  'supplier.updated': 'Sửa nhà cung cấp',
  'warehouse.created': 'Thêm kho',
  'warehouse.updated': 'Sửa kho',
  'supplier_debt.purchase_recorded': 'Ghi công nợ phiếu nhập',
  'supplier_debt.return_recorded': 'Ghi giảm công nợ do trả hàng NCC',
  'supplier_debt.lab_partner_recorded': 'Ghi nợ xét nghiệm gửi đối tác',
  'supplier_debt.lab_partner_reversed': 'Đảo bút toán công nợ xét nghiệm đối tác',
  'supplier_debt.opening_balance_recorded': 'Khai nợ đầu kỳ nhà cung cấp',
  'supplier_debt.payment_reversed': 'Đảo bút toán thanh toán công nợ',
  'supplier_debt_adjustment.created': 'Lập phiếu điều chỉnh công nợ NCC',
  'supplier_debt_adjustment.approved': 'Duyệt phiếu điều chỉnh công nợ NCC',
  'supplier_debt_adjustment.rejected': 'Từ chối phiếu điều chỉnh công nợ NCC',
  'supplier_debt_reconciliation.created': 'Lập biên bản đối chiếu công nợ NCC',
  'supplier_debt_reconciliation.finalized': 'Chốt đối chiếu công nợ NCC',
  'supplier_debt_reconciliation.cancelled': 'Huỷ đối chiếu công nợ NCC',
  'cash_account.created': 'Thêm quỹ',
  'cash_account.updated': 'Sửa quỹ',
  'cash_voucher.viewed': 'Xem phiếu thu/chi',
  'cash_voucher.created': 'Lập phiếu thu/chi',
  'cash_voucher.updated': 'Sửa phiếu thu/chi',
  'cash_voucher.approved': 'Duyệt phiếu thu/chi',
  'cash_voucher.rejected': 'Từ chối phiếu thu/chi',
  'cash_voucher.voided': 'Huỷ phiếu thu/chi',
  'cash_voucher.printed': 'In phiếu thu/chi',
  'patient_wallet.topped_up': 'Nạp tiền ví tạm ứng',
  'patient_wallet.deducted': 'Trừ tiền ví tạm ứng',
  'patient_wallet.credited_back': 'Hoàn tiền vào ví tạm ứng',
  'patient_wallet.settled': 'Tất toán ví tạm ứng',
  'prescription_template.created': 'Thêm đơn thuốc mẫu',
  'prescription_template.updated': 'Sửa đơn thuốc mẫu',
  'advice_template.created': 'Thêm mẫu lời dặn',
  'advice_template.updated': 'Sửa mẫu lời dặn',
  'business_code_template.updated': 'Sửa cấu hình mã hiển thị',
  'prescription_kind_mapping.updated': 'Sửa bảng ánh xạ loại thuốc → loại đơn',
  'prescription_interop.settings_updated': 'Sửa cấu hình liên thông đơn thuốc quốc gia',
  'prescription_interop.facility_credential_saved': 'Lưu mã liên thông của cơ sở (chi nhánh)',
  'prescription_interop.doctor_credential_saved': 'Lưu mã liên thông của bác sĩ',
  'prescription_interop.facility_login': 'Đăng nhập cổng đơn thuốc quốc gia (cơ sở)',
  'prescription_interop.doctor_added_to_facility': 'Thêm bác sĩ vào cơ sở trên cổng đơn thuốc quốc gia',
  'prescription_interop.doctor_removed_from_facility': 'Xoá bác sĩ khỏi cơ sở trên cổng đơn thuốc quốc gia',
  'prescription_interop.submission_sent': 'Gửi đơn thuốc lên cổng đơn thuốc quốc gia',
  'prescription_interop.submission_failed': 'Gửi đơn thuốc lên cổng không thành công',
  'prescription_interop.submission_retried': 'Gửi lại đơn thuốc lên cổng đơn thuốc quốc gia',
  'encounter.interop_info_updated': 'Cập nhật thông tin liên thông đơn thuốc quốc gia',
  'encounter.reassigned': 'Chuyển bác sĩ phụ trách lượt khám',
  'reception_list.exported': 'Xuất danh sách tiếp nhận ra Excel',
  'work_shift_assignment.exported': 'Xuất đăng ký ca làm việc ra Excel',
  'work_shift_assignment.imported': 'Nhập đăng ký ca làm việc từ Excel',

  // doctor-room-session / break-glass
  'doctor_room_session.set': 'Chọn phòng làm việc',
  'break_glass.request': 'Yêu cầu quyền khẩn cấp (break-glass)',
  'break_glass.access': 'Dùng quyền khẩn cấp (break-glass)',

  // work-shift / work-shift-assignment (#101/#102) — bổ sung #109, thiếu từ lúc thêm module
  'work_shift.created': 'Thêm ca làm việc',
  'work_shift.updated': 'Sửa ca làm việc',
  'work_shift_assignment.created': 'Đăng ký ca làm việc',
  'work_shift_assignment.bulk_created': 'Đăng ký ca hàng loạt',
  'work_shift_assignment.copied': 'Sao chép ca làm việc',
  'work_shift_assignment.deleted': 'Xoá ca làm việc',
  'work_schedule_submission.submitted': 'Gửi duyệt đăng ký ca cả tháng',
  'work_schedule_submission.approved': 'Duyệt đăng ký ca cả tháng',
  'work_schedule_submission.returned': 'Trả lại đăng ký ca cả tháng',
  'shift_swap.created': 'Gửi yêu cầu đổi ca',
  'shift_swap.accepted': 'Xác nhận đổi ca',
  'shift_swap.declined': 'Từ chối đổi ca',
  'shift_swap.cancelled': 'Huỷ yêu cầu đổi ca',
  'leave_request.created': 'Gửi đơn xin nghỉ',
  'leave_request.filed_on_behalf': 'Ghi nghỉ hộ nhân viên',
  'leave_request.approved': 'Duyệt đơn xin nghỉ',
  'leave_request.rejected': 'Từ chối đơn xin nghỉ',
  'leave_request.withdrawn': 'Rút đơn xin nghỉ',
  'leave_request.cancelled': 'Huỷ đơn nghỉ đã duyệt',

  // doctor-availability (#094) — action tính động theo trạng thái, bổ sung #109
  'doctor_availability.ended': 'Đóng ca làm việc',
  'doctor_availability.break_started': 'Tạm nghỉ',
  'doctor_availability.resumed': 'Mở lại ca làm việc',

  // cashier-shift ("Chốt ca", 2026-09-03) — thêm nhãn NGAY lúc code, đúng bài học lặp lại
  // #087/#089/#104/#109 (thêm module mới mà quên vá bảng nhãn).
  // Hẹn tái khám (#285)
  'follow_up_reminder.created': 'Ghi lần nhắc hẹn tái khám',
  'follow_up.exported': 'Xuất Excel danh sách hẹn tái khám',
  'daily_report.exported': 'Xuất Excel Báo cáo ngày',
  'operations_report.exported': 'Xuất Excel báo cáo Khám bệnh và vận hành',
  'revenue_report.exported': 'Xuất Excel báo cáo Doanh thu',
  'doctor_report.exported': 'Xuất Excel báo cáo Bác sĩ',
  'clinical_report.exported': 'Xuất Excel báo cáo Chuyên môn',
  'quality_report.exported': 'Xuất Excel báo cáo Chất lượng và tuân thủ',
  'patient_report.exported': 'Xuất Excel báo cáo Bệnh nhân',
  'pharmacy_report.exported': 'Xuất Excel báo cáo Thuốc và vật tư',
  'system_report.exported': 'Xuất Excel báo cáo Toàn hệ thống',
  'wallet_list.exported': 'Xuất Excel danh sách ví tạm ứng',
  'supplier_debt.exported': 'Xuất Excel công nợ nhà cung cấp',
  'supplier_debt.ledger_exported': 'Xuất Excel sổ công nợ nhà cung cấp',
  'supplier_debt.lab_partner_statement_exported': 'Xuất Excel bảng kê mẫu gửi đối tác',
  'stock_balance.exported': 'Xuất Excel tồn kho và hạn dùng',
  'audit_log.exported': 'Xuất Excel nhật ký kiểm toán',

  'cashier_shift.opened': 'Mở ca',
  'cashier_shift.closed': 'Chốt ca',
  'cashier_shift.discrepancy_resolved': 'Xử lý chênh lệch phiếu chốt ca',
  'cashier_shift.approved': 'Duyệt phiếu chốt ca',
  'cashier_shift.edited': 'Sửa phiếu chốt ca đã khoá',
};

export function labelForAuditAction(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

/**
 * Thao tác "phá kính" (break-glass, `.claude/docs/security-audit.md`) — luôn vượt qua kiểm tra
 * quyền `data_scope` thông thường, cần cảnh báo nổi bật riêng khi rà soát "Nhật ký hoạt động"
 * (S5-05, chủ dự án yêu cầu trực tiếp) thay vì lẫn vào các dòng hoạt động bình thường khác.
 */
export function isBreakGlassAction(action: string): boolean {
  return action === 'break_glass.request' || action === 'break_glass.access';
}
