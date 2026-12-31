import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { extendZodWithOpenApi, OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

// Bắt buộc trước khi dùng `request.params`/`request.query` — zod-to-openapi cần `.openapi()`
// (patch vào ZodType.prototype) để tự sinh định nghĩa parameter từ field của z.object thường.
extendZodWithOpenApi(z);
import {
  allergenGroupSummarySchema,
  allergenItemSchema,
  allowFreeTextPrescriptionStatusSchema,
  prescriptionSplitBlockStatusSchema,
  medicationGuideStatusSchema,
  medicationGuideSchema,
  amendClinicalNoteRequestSchema,
  amendDiagnosesRequestSchema,
  amendPrescriptionRequestSchema,
  appointmentPhoneLookupQuerySchema,
  appointmentPhoneLookupResponseSchema,
  appointmentSummarySchema,
  allowStaffSelfScheduleStatusSchema,
  sidebarAutoCollapseStatusSchema,
  soloClinicWorkflowStatusSchema,
  pharmacyStockTrackingStatusSchema,
  breakGlassRequestSchema,
  breakGlassResponseSchema,
  clinicPrintHeaderSchema,
  ownerDashboardQuerySchema,
  ownerDashboardSchema,
  dailyReportQuerySchema,
  exportAuditLogQuerySchema,
  exportSupplierDebtQuerySchema,
  exportWalletsQuerySchema,
  listStockBalancesQuerySchema as exportStockBalancesQuerySchema,
  dailyReportSchema,
  visitBookQuerySchema,
  visitBookExportQuerySchema,
  visitBookResponseSchema,
  operationsPeriodQuerySchema,
  revenuePeriodQuerySchema,
  doctorReportQuerySchema,
  patientReportQuerySchema,
  clinicalReportQuerySchema,
  vaccinationReportQuerySchema,
  createVaccineEstimateRequestSchema,
  createVaccinePlanOrdersRequestSchema,
  createVaccinePlanOrdersResponseSchema,
  listVaccineEstimatesQuerySchema,
  listVaccineEstimatesResponseSchema,
  updateVaccineEstimateRequestSchema,
  vaccineAvailabilitySchema,
  vaccineEstimateDetailSchema,
  vaccinePlanDetailSchema,
  vaccinePlanQuerySchema,
  vaccinePlanSchema,
  vaccinationRegisterQuerySchema,
  vaccinationRegisterExportQuerySchema,
  vaccinationPacksQuerySchema,
  vaccinationReportVaccinesSchema,
  vaccinationDoseReportSchema,
  vaccinationRegisterResponseSchema,
  vaccinationNotGivenReportSchema,
  vaccinationPackReportSchema,
  qualityIncompleteQuerySchema,
  qualityInteropQuerySchema,
  qualityIncompleteReportSchema,
  qualityInteropReportSchema,
  clinicalDiagnosisReportSchema,
  clinicalSeasonQuerySchema,
  clinicalSeasonReportSchema,
  clinicalParaclinicalReportSchema,
  patientNewReturningReportSchema,
  patientDemographicsReportSchema,
  patientReturnRateQuerySchema,
  patientReturnRateReportSchema,
  patientNotReturningReportSchema,
  pharmacyReportQuerySchema,
  systemPeriodQuerySchema,
  systemMonthlyQuerySchema,
  systemOverviewReportSchema,
  systemRankingReportSchema,
  systemMonthlyReportSchema,
  systemCrossReportSchema,
  controlledReportQuerySchema,
  pharmacyDispensedReportSchema,
  pharmacyMarginReportSchema,
  pharmacyControlledReportSchema,
  serviceConsumptionReportQuerySchema,
  serviceConsumptionByServiceReportSchema,
  serviceConsumptionByCustomerReportSchema,
  serviceConsumptionByItemReportSchema,
  serviceConsumptionByBranchReportSchema,
  doctorPerformanceReportSchema,
  doctorOrderMixReportSchema,
  doctorHoursReportSchema,
  revenueByPeriodQuerySchema,
  revenueByPeriodReportSchema,
  revenueByServiceReportSchema,
  revenueByMethodReportSchema,
  revenueUnpaidReportSchema,
  revenueByCashierReportSchema,
  peakHoursReportSchema,
  waitingReportSchema,
  cancellationReportSchema,
  followUpReportSchema,
  serviceNormQuerySchema,
  serviceNormResponseSchema,
  putServiceNormRequestSchema,
  encounterConsumptionResponseSchema,
  recordConsumptionRequestSchema,
  reverseConsumptionRequestSchema,
  bookingSourceReportSchema,
  cashierDashboardSchema,
  listFollowUpsQuerySchema,
  listFollowUpsResponseSchema,
  listFollowUpRemindersResponseSchema,
  createFollowUpReminderRequestSchema,
  receptionDashboardSchema,
  doctorDashboardSchema,
  deferredPaymentStatusSchema,
  applyInvoiceDiscountRequestSchema,
  combinedInvoicePrintResponseSchema,
  getBillingInvoiceQuerySchema,
  invoiceResponseSchema,
  listBillingInvoicesQuerySchema,
  listBillingInvoicesResponseSchema,
  markInvoicePaidRequestSchema,
  payInvoiceBatchRequestSchema,
  payInvoiceWithWalletRequestSchema,
  topUpAndPayInvoiceBatchRequestSchema,
  printInvoiceRequestSchema,
  refundInvoiceItemsRequestSchema,
  declineServicesRequestSchema,
  declineQuoteRequestSchema,
  declinePreviewQuerySchema,
  serviceDeclinePreviewSchema,
  serviceDeclineQuoteSchema,
  vaccinationRefundPreviewQuerySchema,
  vaccinationRefundPreviewSchema,
  vaccinationRefundRequestSchema,
  refundInvoiceRequestSchema,
  revertInvoicePaymentRequestSchema,
  saveInvoiceDraftRequestSchema,
  topUpAndPayInvoiceWithWalletRequestSchema,
  getPatientWalletQuerySchema,
  listWalletsQuerySchema,
  listWalletsResponseSchema,
  listWalletTransactionsQuerySchema,
  listWalletTransactionsResponseSchema,
  listWalletActivityQuerySchema,
  listWalletActivityResponseSchema,
  patientWalletSchema,
  settleWalletRequestSchema,
  settleWalletResponseSchema,
  topUpWalletRequestSchema,
  topUpWalletResponseSchema,
  cancelAppointmentRequestSchema,
  cancelEncounterRequestSchema,
  reassignEncounterRequestSchema,
  releaseEncounterRequestSchema,
  createDrugRequestSchema,
  drugSummarySchema,
  listDrugsQuerySchema,
  listDrugsResponseSchema,
  prescriptionResponseSchema,
  previousPrescriptionResponseSchema,
  savePrescriptionItemsRequestSchema,
  savePrescriptionRequiredInfoRequestSchema,
  narcoticCommitmentResponseSchema,
  saveNarcoticCommitmentRequestSchema,
  longTermDiseaseListResponseSchema,
  acknowledgePrescriptionWarningRequestSchema,
  signPrescriptionRequestSchema,
  updateDrugRequestSchema,
  createSupplierRequestSchema,
  updateSupplierRequestSchema,
  supplierSummarySchema,
  listSuppliersResponseSchema,
  createWarehouseRequestSchema,
  updateWarehouseRequestSchema,
  warehouseSummarySchema,
  listWarehousesResponseSchema,
  createPrescriptionTemplateRequestSchema,
  updatePrescriptionTemplateRequestSchema,
  prescriptionTemplateSchema,
  listPrescriptionTemplatesResponseSchema,
  listPrescriptionTemplatesQuerySchema,
  createAdviceTemplateRequestSchema,
  updateAdviceTemplateRequestSchema,
  adviceTemplateSchema,
  createDrugInteractionRequestSchema,
  approveDefaultRulesRequestSchema,
  approveDefaultRulesResponseSchema,
  createIngredientDoseRuleRequestSchema,
  ingredientDoseImportPreviewResponseSchema,
  ingredientDoseRuleItemSchema,
  listIngredientDoseRulesResponseSchema,
  updateIngredientDoseRuleRequestSchema,
  createPregnancyDrugRuleRequestSchema,
  listPregnancyDrugRulesResponseSchema,
  ruleReviewersResponseSchema,
  pregnancyDrugImportPreviewResponseSchema,
  catalogImportCommitResponseSchema,
  importInspectResponseSchema,
  pregnancyDrugRuleItemSchema,
  ruleVersionQuerySchema,
  savePregnancyStatusRequestSchema,
  updatePregnancyDrugRuleRequestSchema,
  createVaccineRequestSchema,
  cancelMaternityPackChangeRequestSchema,
  cancelMaternityPackRequestSchema,
  createMaternityPackRequestSchema,
  createMaternityPackTemplateRequestSchema,
  deleteMaternityPackTemplateRequestSchema,
  listMaternityPackTemplatesResponseSchema,
  listMaternityPacksQuerySchema,
  listMaternityPacksResponseSchema,
  maternityPackChangePreviewRequestSchema,
  maternityPackChangePreviewSchema,
  maternityPackChangeRequestSchema,
  maternityPackChangeResponseSchema,
  maternityPackContextSchema,
  maternityPackDetailSchema,
  maternityPackRefundPreviewSchema,
  maternityPackTemplateSchema,
  openMaternityEpisodeRequestSchema,
  patientMaternityPackQuerySchema,
  patientMaternityPackSchema,
  refundMaternityPackRequestSchema,
  releaseMaternityUsageRequestSchema,
  updateMaternityPackRequestSchema,
  updateMaternityPackTemplateRequestSchema,
  createVaccinePackTemplateRequestSchema,
  listVaccinePackTemplatesResponseSchema,
  cancelVaccinePackRequestSchema,
  createVaccinePackRequestSchema,
  listVaccinePacksQuerySchema,
  listVaccinePacksResponseSchema,
  listPatientVaccinePacksResponseSchema,
  patientVaccinePackSchema,
  cancelVaccinePackChangeRequestSchema,
  changeVaccinePackProductRequestSchema,
  changeVaccinePackProductResponseSchema,
  vaccinePackChangePreviewQuerySchema,
  vaccinePackChangePreviewSchema,
  rescheduleVaccinePackDosePreviewQuerySchema,
  rescheduleVaccinePackDosePreviewSchema,
  rescheduleVaccinePackDoseRequestSchema,
  rescheduleVaccineAppointmentRequestSchema,
  rescheduleVaccineAppointmentResponseSchema,
  vaccineAppointmentDosesQuerySchema,
  vaccineAppointmentDosesResponseSchema,
  updateVaccinePackRequestSchema,
  vaccinePackDetailSchema,
  vaccinePackOtherDosesQuerySchema,
  vaccinePackOtherDosesResponseSchema,
  updateVaccinePackTemplateRequestSchema,
  vaccinePackTemplateSchema,
  linkVaccineProductRequestSchema,
  listVaccinesResponseSchema,
  replaceVaccineDosesRequestSchema,
  updateVaccineRequestSchema,
  vaccineItemSchema,
  createExternalMedicationRequestSchema,
  currentMedicationsResponseSchema,
  externalMedicationOptionsResponseSchema,
  externalMedicationSchema,
  stopExternalMedicationRequestSchema,
  disableDrugInteractionRequestSchema,
  drugInteractionItemSchema,
  drugInteractionVersionQuerySchema,
  listDrugInteractionsResponseSchema,
  updateDrugInteractionRequestSchema,
  listAdviceTemplatesResponseSchema,
  listAdviceTemplatesQuerySchema,
  vaccinationInteropStatusSchema,
  vaccinationInteropSettingsResponseSchema,
  updateVaccinationInteropSettingsRequestSchema,
  listVaccinationInteropAccountsResponseSchema,
  saveVaccinationInteropAccountRequestSchema,
  vaccinationInteropActionResultSchema,
  listVaccinationSubmissionsQuerySchema,
  listVaccinationSubmissionsResponseSchema,
  vaccinationSubmissionActionResponseSchema,
  immunizationProfileResponseSchema,
  saveImmunizationProfileRequestSchema,
  prescriptionInteropSettingsResponseSchema,
  interopActionResultSchema,
  updatePrescriptionInteropSettingsRequestSchema,
  prescriptionInteropStatusSchema,
  listInteropFacilitiesResponseSchema,
  listInteropDoctorsResponseSchema,
  saveInteropCredentialRequestSchema,
  encounterInteropInfoResponseSchema,
  saveEncounterInteropInfoRequestSchema,
  listInteropSubmissionsQuerySchema,
  listInteropSubmissionsResponseSchema,
  interopSubmissionActionResponseSchema,
  cashAccountSchema,
  createCashAccountRequestSchema,
  updateCashAccountRequestSchema,
  listCashAccountsResponseSchema,
  cashVoucherSchema,
  createCashVoucherRequestSchema,
  updateCashVoucherRequestSchema,
  voidCashVoucherRequestSchema,
  approveCashVoucherRequestSchema,
  rejectCashVoucherRequestSchema,
  listCashVouchersQuerySchema,
  listCashVouchersResponseSchema,
  getCashBookLedgerQuerySchema,
  cashBookLedgerAccountsQuerySchema,
  cashBookLedgerResponseSchema,
  cashFlowReportQuerySchema,
  cashFlowReportResponseSchema,
  changePasswordRequestSchema,
  changePasswordResponseSchema,
  checkInRequestSchema,
  checkPatientDuplicateQuerySchema,
  checkPatientDuplicateResponseSchema,
  businessCodeTemplateItemSchema,
  businessCodeTypeSchema,
  listBusinessCodeTemplatesResponseSchema,
  prescriptionStandardReadinessResponseSchema,
  narcoticSettingsResponseSchema,
  updateNarcoticSettingsRequestSchema,
  prescriptionKindMappingResponseSchema,
  updatePrescriptionKindMappingRequestSchema,
  updateBusinessCodeTemplateRequestSchema,
  backupStatusResponseSchema,
  encryptionKeyStatusResponseSchema,
  backupConfigResponseSchema,
  backupRunRequestResponseSchema,
  updateBackupConfigRequestSchema,
  clinicProfileSchema,
  clinicSettingsSchema,
  clinicalNoteResponseSchema,
  completeConsultationRequestSchema,
  diagnosisSuggestionRequestSchema,
  diagnosisSuggestionResponseSchema,
  icd10SuggestionStatusSchema,
  addRestrictedIcd10RequestSchema,
  listRestrictedIcd10ResponseSchema,
  createInsuranceCardRequestSchema,
  attachCareEpisodeEncountersRequestSchema,
  birthHistoryResponseSchema,
  careEpisodeFlagsResponseSchema,
  careEpisodeListResponseSchema,
  closeCareEpisodeRequestSchema,
  detachCareEpisodeEncounterRequestSchema,
  openCareEpisodeRequestSchema,
  registerInfantRequestSchema,
  savePregnancyRiskRequestSchema,
  updatePregnancyEpisodeRequestSchema,
  reopenCareEpisodeRequestSchema,
  saveBirthHistoryRequestSchema,
  obgynHistoryResponseSchema,
  saveObgynHistoryRequestSchema,
  abortionEncounterResponseSchema,
  gynCareQuerySchema,
  gynCareResponseSchema,
  gynDueResponseSchema,
  saveExternalScreeningRequestSchema,
  confirmScreeningStepRequestSchema,
  voidGynCareEntryRequestSchema,
  saveExternalContraceptiveRequestSchema,
  createInjectionRequestSchema,
  stopContraceptiveRequestSchema,
  gynSupplyOptionsQuerySchema,
  gynSupplyOptionsResponseSchema,
  listContraceptiveTypesResponseSchema,
  saveContraceptiveTypeRequestSchema,
  procedureViewSchema,
  saveProcedureRequestSchema,
  amendProcedureRequestSchema,
  procedureObservationInputSchema,
  listGynFollowUpsQuerySchema,
  listGynFollowUpsResponseSchema,
  exportGynFollowUpsQuerySchema,
  amendAbortionRecordRequestSchema,
  cancelAbortionRecordRequestSchema,
  createAbortionContactRequestSchema,
  listAbortionFollowUpsQuerySchema,
  listAbortionFollowUpsResponseSchema,
  patientAbortionRecordsResponseSchema,
  saveAbortionRecordRequestSchema,
  saveAbortionSupportRequestSchema,
  signAbortionRecordRequestSchema,
  gynecologicalExamResponseSchema,
  antenatalExamResponseSchema,
  amendPostpartumExamRequestSchema,
  createBirthEpisodeRequestSchema,
  createPostpartumContactRequestSchema,
  listPostpartumContactsResponseSchema,
  listPostpartumFollowUpsQuerySchema,
  listPostpartumFollowUpsResponseSchema,
  listPostpartumVisitsResponseSchema,
  obgynGynecologyReportSchema,
  obgynPackReportSchema,
  obgynPeriodQuerySchema,
  obgynPregnancyListQuerySchema,
  obgynPregnancyListSchema,
  obgynPregnancyReportSchema,
  obgynQualityReportSchema,
  obgynScreeningOverdueListSchema,
  obgynSnapshotQuerySchema,
  postpartumExamResponseSchema,
  savePostpartumExamRequestSchema,
  savePostpartumScreeningRequestSchema,
  antenatalVisitListResponseSchema,
  antenatalScheduleResponseSchema,
  saveAntenatalScheduleRequestSchema,
  antenatalMilestoneListResponseSchema,
  markAntenatalMilestoneRequestSchema,
  pregnancyUltrasoundListResponseSchema,
  antenatalRegisterQuerySchema,
  antenatalRegisterResponseSchema,
  listPregnancyFollowUpsQuerySchema,
  listPregnancyFollowUpsResponseSchema,
  listPregnancyContactsResponseSchema,
  createPregnancyContactRequestSchema,
  amendAntenatalExamRequestSchema,
  saveAntenatalExamRequestSchema,
  saveGynecologicalExamRequestSchema,
  amendGynecologicalExamRequestSchema,
  getPatientGrowthQuerySchema,
  growthIndicatorSchema,
  growthSexSchema,
  growthReferenceCurveResponseSchema,
  patientGrowthResponseSchema,
  previewGrowthRequestSchema,
  previewGrowthResponseSchema,
  createPatientDocumentFolderRequestSchema,
  listPatientDocumentEncounterOptionsResponseSchema,
  listPatientDocumentsQuerySchema,
  listPatientDocumentsResponseSchema,
  patientDocumentFolderSchema,
  patientDocumentSchema,
  removePatientDocumentFolderQuerySchema,
  removePatientDocumentQuerySchema,
  renamePatientDocumentFolderRequestSchema,
  updatePatientDocumentRequestSchema,
  encounterInsuranceSchema,
  insuranceStatusSchema,
  followUpFeatureStatusSchema,
  labPartnerFeatureStatusSchema,
  stockRequestFeatureStatusSchema,
  patientDocumentsFeatureStatusSchema,
  dicomFeatureStatusSchema,
  adultNationalIdRequiredStatusSchema,
  receptionInfantPrioritySuggestionStatusSchema,
  patientDocumentUsageSchema,
  patientDocumentThumbnailResultSchema,
  purchaseOrderSettingsSchema,
  getStockRequestRestockResponseSchema,
  purchaseOrderDetailSchema,
  listPurchaseOrdersQuerySchema,
  listPurchaseOrdersResponseSchema,
  getPurchaseOrderPendingCountsResponseSchema,
  getPurchaseOrderOptionsResponseSchema,
  createPurchaseOrderRequestSchema,
  updatePurchaseOrderRequestSchema,
  versionedPurchaseOrderRequestSchema,
  rejectPurchaseOrderRequestSchema,
  cancelPurchaseOrderRequestSchema,
  closePurchaseOrderRequestSchema,
  resolveStockRequestWithdrawRequestSchema,
  listInsuranceCardsResponseSchema,
  saveInsuranceCardResponseSchema,
  updateInsuranceCardRequestSchema,
  consultationDetailResponseSchema,
  prescriptionPrintInfoQuerySchema,
  prescriptionPrintInfoSchema,
  createAppointmentRequestSchema,
  createExamStationRequestSchema,
  createFloorRequestSchema,
  createPatientRequestSchema,
  createRoleRequestSchema,
  createRoomRequestSchema,
  createUserAccountRequestSchema,
  doctorAvailabilityBoardResponseSchema,
  doctorAvailabilityPolicySchema,
  doctorAvailabilitySchema,
  doctorShiftSummarySchema,
  doctorClosingStateSchema,
  doctorPendingClosuresBoardSchema,
  closePendingRequestSchema,
  closePendingResponseSchema,
  shiftSummaryQuerySchema,
  editAppointmentRequestSchema,
  encounterSummarySchema,
  examStationSummarySchema,
  floorSummarySchema,
  listAppointmentsQuerySchema,
  listAppointmentsResponseSchema,
  listAuditLogQuerySchema,
  listAuditLogResponseSchema,
  listDoctorsResponseSchema,
  listExamStationsQuerySchema,
  listExamStationsResponseSchema,
  listFloorsResponseSchema,
  listIcd10ChaptersResponseSchema,
  listIcd10CodesQuerySchema,
  listIcd10CodesResponseSchema,
  listIcd10GroupsQuerySchema,
  listIcd10GroupsResponseSchema,
  listPatientsQuerySchema,
  listPatientsResponseSchema,
  listProvincesResponseSchema,
  listReferenceCatalogResponseSchema,
  listRolesResponseSchema,
  listRoomOptionsResponseSchema,
  listRoomsResponseSchema,
  listWardsResponseSchema,
  listLoginHistoryQuerySchema,
  listUserAccountsQuerySchema,
  loginHistoryResponseSchema,
  listUserAccountsResponseSchema,
  loginRequestSchema,
  loginResponseSchema,
  logoutResponseSchema,
  markNoShowRequestSchema,
  meResponseSchema,
  mergePatientsRequestSchema,
  mergePatientsResponseSchema,
  patientByNationalIdQuerySchema,
  patientByNationalIdResponseSchema,
  patientByPhoneQuerySchema,
  patientByPhoneResponseSchema,
  patientDetailSchema,
  createAllergenGroupRequestSchema,
  createAllergenRequestSchema,
  createDepartmentRequestSchema,
  createDepartmentTypeRequestSchema,
  createReferenceCatalogRequestSchema,
  departmentSummarySchema,
  departmentTypeSummarySchema,
  listAllergenGroupsResponseSchema,
  listAllergensResponseSchema,
  listDepartmentOptionsQuerySchema,
  listDepartmentOptionsResponseSchema,
  listDepartmentsResponseSchema,
  listDepartmentTypesResponseSchema,
  updateAllergenGroupRequestSchema,
  updateAllergenRequestSchema,
  updateDepartmentRequestSchema,
  updateDepartmentTypeRequestSchema,
  patientClinicalSummaryQuerySchema,
  listPatientEncounterHistoryQuerySchema,
  patientVitalTrendResponseSchema,
  recordPatientProgressPrintRequestSchema,
  patientEncounterHistoryResponseSchema,
  medicalRecordParaclinicalResponseSchema,
  patientClinicalSummaryResponseSchema,
  doctorUnseenResultsResponseSchema,
  receptionListQuerySchema,
  receptionListResponseSchema,
  recordVitalSignRequestSchema,
  referenceCatalogCategorySchema,
  referenceCatalogItemSchema,
  referenceCatalogVersionQuerySchema,
  registerReceptionRequestSchema,
  refreshResponseSchema,
  renameRoleRequestSchema,
  rescheduleAppointmentRequestSchema,
  resetUserPasswordRequestSchema,
  unlockUserAccountRequestSchema,
  hideRoleRequestSchema,
  roleWithMatrixResponseSchema,
  roomSessionSchema,
  roomSummarySchema,
  saveClinicalNoteRequestSchema,
  saveDiagnosesRequestSchema,
  saveDiagnosesResponseSchema,
  searchIcd10QuerySchema,
  searchIcd10ResponseSchema,
  setDoctorAvailabilityRequestSchema,
  setRoomSessionRequestSchema,
  startConsultationRequestSchema,
  updateClinicProfileRequestSchema,
  updateClinicSettingsRequestSchema,
  updateExamStationRequestSchema,
  updateFloorRequestSchema,
  updatePatientRequestSchema,
  updateReferenceCatalogRequestSchema,
  updateOwnProfileRequestSchema,
  updateRolePermissionsRequestSchema,
  updateRoomRequestSchema,
  updateUserAccountRequestSchema,
  userAccountSummarySchema,
  vitalSignResponseSchema,
  createWorkShiftRequestSchema,
  updateWorkShiftRequestSchema,
  listWorkShiftsResponseSchema,
  workShiftItemSchema,
  bulkCreateWorkShiftAssignmentRequestSchema,
  copyWorkShiftAssignmentsRequestSchema,
  createWorkShiftAssignmentRequestSchema,
  deleteWorkShiftAssignmentRequestSchema,
  doctorWorkShiftsForDateResponseSchema,
  doctorWorkShiftsQuerySchema,
  listWorkShiftAssignmentsQuerySchema,
  listWorkShiftAssignmentsResponseSchema,
  workShiftAssignmentBulkResultSchema,
  workShiftAssignmentItemSchema,
  importWorkShiftAssignmentsPreviewResponseSchema,
  drugImportPreviewResponseSchema,
  listPrintTemplatesResponseSchema,
  listResolvedPrintTemplatesResponseSchema,
  createPrintTemplateRequestSchema,
  updatePrintTemplateRequestSchema,
  deletePrintTemplateRequestSchema,
  printQuickSetupRequestSchema,
  printQuickSetupResponseSchema,
  printTemplateSchema,
  drugImportCommitResponseSchema,
  importWorkShiftAssignmentsCommitResponseSchema,
  workShiftAssignmentMonthSchema,
  workShiftAssignmentMonthLockStatusQuerySchema,
  workShiftAssignmentMonthLockStatusResponseSchema,
  workShiftAssignmentBusinessHoursResponseSchema,
  approveCashierShiftRequestSchema,
  cashierShiftBlindCloseStatusSchema,
  cashierShiftRequiredStatusSchema,
  walletMixedPaymentStatusSchema,
  cashierShiftDetailSchema,
  cashierShiftInvoicePaymentsResponseSchema,
  cashierShiftSummarySchema,
  closeCashierShiftRequestSchema,
  currentCashierShiftResponseSchema,
  editCashierShiftRequestSchema,
  listCashierShiftsQuerySchema,
  listCashierShiftsResponseSchema,
  openCashierShiftRequestSchema,
  resolveCashierShiftDiscrepancyRequestSchema,
  createStockReceiptRequestSchema,
  listReturnableIssueLinesQuerySchema,
  listReturnableIssueLinesResponseSchema,
  updateStockReceiptRequestSchema,
  approveStockReceiptRequestSchema,
  rejectStockReceiptRequestSchema,
  voidStockReceiptRequestSchema,
  listStockReceiptsQuerySchema,
  listStockReceiptsResponseSchema,
  stockReceiptDetailSchema,
  getDrugLedgerQuerySchema,
  getDrugLedgerResponseSchema,
  listStockBalancesQuerySchema,
  listStockBalancesResponseSchema,
  getStockOnHandSummaryQuerySchema,
  getStockOnHandSummaryResponseSchema,
  getDrugBatchBalancesQuerySchema,
  getDrugBatchBalancesResponseSchema,
  listStockExpiryWarningsQuerySchema,
  listStockExpiryWarningsResponseSchema,
  createStockIssueRequestSchema,
  controlledDrugReturnDetailSchema,
  createControlledDrugReturnRequestSchema,
  destroyControlledDrugReturnRequestSchema,
  listControlledDrugReturnsQuerySchema,
  listControlledDrugReturnsResponseSchema,
  listReturnablePrescriptionsQuerySchema,
  listReturnablePrescriptionsResponseSchema,
  returnablePrescriptionDetailSchema,
  voidStockIssueRequestSchema,
  listStockIssuesQuerySchema,
  listStockIssuesResponseSchema,
  stockIssueDetailSchema,
  medicineLabelsResponseSchema,
  createManualStockIssueRequestSchema,
  updateManualStockIssueRequestSchema,
  approveStockIssueRequestSchema,
  rejectStockIssueRequestSchema,
  getPrescriptionDispenseStatusQuerySchema,
  getPrescriptionDispenseStatusResponseSchema,
  listDispenseQueueQuerySchema,
  listDispenseQueueResponseSchema,
  createStockCountRequestSchema,
  updateStockCountRequestSchema,
  approveStockCountRequestSchema,
  rejectStockCountRequestSchema,
  listStockCountsQuerySchema,
  listStockCountsResponseSchema,
  stockCountDetailSchema,
  createStockTransferRequestSchema,
  updateStockTransferRequestSchema,
  shipStockTransferRequestSchema,
  rejectStockTransferRequestSchema,
  receiveStockTransferRequestSchema,
  listStockTransfersQuerySchema,
  listStockTransfersResponseSchema,
  rejectStockTransferReceiptRequestSchema,
  confirmStockTransferReturnRequestSchema,
  resolveStockTransferVarianceRequestSchema,
  getStockTransferPendingCountsResponseSchema,
  getStockTransferShrinkageQuerySchema,
  getStockTransferShrinkageResponseSchema,
  listWarehousesQuerySchema,
  listWarehouseTransferDestinationsResponseSchema,
  listCashAccountsQuerySchema,
  clinicPrintHeaderQuerySchema,
  stockTransferDetailSchema,
  addStockRequestLinesRequestSchema,
  allocateStockRequestRequestSchema,
  cancelStockRequestRequestSchema,
  createStockRequestRequestSchema,
  escalateStockRequestRequestSchema,
  escalateStockRequestResponseSchema,
  getStockRequestLowStockQuerySchema,
  getStockRequestLowStockResponseSchema,
  getStockRequestOptionsResponseSchema,
  getStockRequestPendingCountsResponseSchema,
  listStockRequestsQuerySchema,
  listStockRequestsResponseSchema,
  rejectStockRequestRequestSchema,
  stockRequestDetailSchema,
  updateStockRequestNoteRequestSchema,
  updateStockRequestRequestSchema,
  versionedStockRequestRequestSchema,
  withdrawStockRequestLinesRequestSchema,
  getStockLedgerReportQuerySchema,
  getStockLedgerReportResponseSchema,
  recordSupplierDebtOpeningBalanceRequestSchema,
  supplierDebtSummarySchema,
  listSupplierDebtSummariesResponseSchema,
  listSupplierDebtLedgerQuerySchema,
  listSupplierDebtLedgerResponseSchema,
  listSupplierDebtReceiptsResponseSchema,
  recordSupplierDebtPaymentRequestSchema,
  listSupplierDebtPaymentsQuerySchema,
  listSupplierDebtPaymentsResponseSchema,
  recordSupplierDebtRefundRequestSchema,
  createSupplierDebtAdjustmentRequestSchema,
  approveSupplierDebtAdjustmentRequestSchema,
  rejectSupplierDebtAdjustmentRequestSchema,
  supplierDebtAdjustmentSchema,
  listSupplierDebtAdjustmentsQuerySchema,
  listSupplierDebtAdjustmentsResponseSchema,
  previewSupplierDebtReconciliationQuerySchema,
  previewSupplierDebtReconciliationResponseSchema,
  createSupplierDebtReconciliationRequestSchema,
  finalizeSupplierDebtReconciliationRequestSchema,
  supplierDebtReconciliationSchema,
  listSupplierDebtReconciliationsResponseSchema,
  createLabIndicatorRequestSchema,
  createResultTemplateRequestSchema,
  createTechnicalServiceRequestSchema,
  labIndicatorDetailSchema,
  listLabIndicatorsQuerySchema,
  listLabIndicatorsResponseSchema,
  listResultTemplatesQuerySchema,
  listResultTemplatesResponseSchema,
  listTechnicalServicesQuerySchema,
  labPartnerSummaryResponseSchema,
  listLabPartnerPendingResponseSchema,
  listLabPartnerDoneResponseSchema,
  listLabPartnerAwaitingQuerySchema,
  listLabPartnerAwaitingResponseSchema,
  labPartnerQueueCountsSchema,
  receiveLabPartnerResultResponseSchema,
  rejectLabPartnerItemRequestSchema,
  approveLabPartnerResultRequestSchema,
  saveLabPartnerIndicatorsRequestSchema,
  labPartnerIndicatorSheetSchema,
  returnLabPartnerResultRequestSchema,
  listLabPartnerQueueQuerySchema,
  labPartnerStatementQuerySchema,
  labPartnerStatementResponseSchema,
  labPartnerPendingSummarySchema,
  listLabPartnerSentResponseSchema,
  sendLabPartnerSamplesRequestSchema,
  sendLabPartnerSamplesResponseSchema,
  listTechnicalServicesResponseSchema,
  resultTemplateItemSchema,
  technicalServiceDetailSchema,
  updateLabIndicatorRequestSchema,
  updateResultTemplateRequestSchema,
  updateTechnicalServiceRequestSchema,
  createPriceListRequestSchema,
  createServicePackageRequestSchema,
  listPriceListsQuerySchema,
  listPriceListsResponseSchema,
  listServicePackagesQuerySchema,
  listServicePackagesResponseSchema,
  lookupPriceQuerySchema,
  lookupPriceResponseSchema,
  priceListDetailSchema,
  resolvePricesRequestSchema,
  resolvePricesResponseSchema,
  searchPriceableItemsQuerySchema,
  searchPriceableItemsResponseSchema,
  servicePackageDetailSchema,
  updatePriceListRequestSchema,
  updateServicePackageRequestSchema,
  getClinicalOrderResponseSchema,
  getVaccinationOrderResponseSchema,
  getVaccinationQueueResponseSchema,
  getVaccinationWatchQuerySchema,
  getVaccinationWatchResponseSchema,
  completeVaccinationObservationRequestSchema,
  completeVaccinationObservationResponseSchema,
  vaccinationConfirmationSchema,
  getVaccinationBookResponseSchema,
  createExternalVaccinationRequestSchema,
  amendVaccinationRecordRequestSchema,
  getVaccinationStationsResponseSchema,
  getVaccinationAdministerResponseSchema,
  startVaccinationSessionRequestSchema,
  administerVaccinationRequestSchema,
  notGivenVaccinationRequestSchema,
  saveVaccinationOrderRequestSchema,
  signVaccinationOrderRequestSchema,
  cancelVaccinationOrderItemRequestSchema,
  vaccinationQuickPackRequestSchema,
  saveClinicalOrderRequestSchema,
  getParaclinicalResultResponseSchema,
  itemsByGroupsRequestSchema,
  listPriceableGroupsResponseSchema,
  amendParaclinicalResultRequestSchema,
  listClinicalOrdersQuerySchema,
  listClinicalOrdersResponseSchema,
  printClinicalOrderResponseSchema,
  listParaclinicalLookupQuerySchema,
  listParaclinicalLookupResponseSchema,
  listPatientIndicatorsResponseSchema,
  listPatientParaclinicalResultsQuerySchema,
  listPatientParaclinicalResultsResponseSchema,
  patientIndicatorTrendQuerySchema,
  patientIndicatorTrendResponseSchema,
  listParaclinicalQueueQuerySchema,
  listParaclinicalQueueResponseSchema,
  saveParaclinicalResultRequestSchema,
  startParaclinicalItemsRequestSchema,
  startParaclinicalItemsResponseSchema,
  collectSpecimenTubesRequestSchema,
  lookupSpecimenTubeQuerySchema,
  lookupSpecimenTubeResponseSchema,
  printSpecimenTubesRequestSchema,
  recollectSpecimenTubeRequestSchema,
  specimenCollectionResponseSchema,
  splitSpecimenTubeRequestSchema,
  uncollectSpecimenTubesRequestSchema,
  approveLeaveRequestRequestSchema,
  cancelLeaveRequestRequestSchema,
  createLeaveRequestOnBehalfRequestSchema,
  createLeaveRequestRequestSchema,
  leaveRequestAffectedAppointmentsResponseSchema,
  leaveRequestItemSchema,
  leaveRequestMyImpactQuerySchema,
  leaveRequestMyImpactResponseSchema,
  leaveRequestPendingCountResponseSchema,
  listLeaveRequestsQuerySchema,
  listLeaveRequestsResponseSchema,
  rejectLeaveRequestRequestSchema,
  withdrawLeaveRequestRequestSchema,
  acceptShiftSwapRequestSchema,
  approveScheduleSubmissionRequestSchema,
  cancelShiftSwapRequestSchema,
  createShiftSwapRequestSchema,
  declineShiftSwapRequestSchema,
  listScheduleSubmissionsQuerySchema,
  listScheduleSubmissionsResponseSchema,
  listShiftSwapCandidatesResponseSchema,
  listShiftSwapColleaguesResponseSchema,
  listShiftSwapsQuerySchema,
  listShiftSwapsResponseSchema,
  returnScheduleSubmissionRequestSchema,
  scheduleSubmissionItemSchema,
  scheduleSubmissionPendingCountResponseSchema,
  shiftSwapCheckResponseSchema,
  shiftSwapCountResponseSchema,
  shiftSwapItemSchema,
  submitScheduleSubmissionRequestSchema,
  branchSummarySchema,
  createBranchRequestSchema,
  listBranchesQuerySchema,
  listBranchesResponseSchema,
  systemVersionSchema,
  softwareUpdateStatusSchema,
  tenantContextResponseSchema,
  platformLoginRequestSchema,
  platformLoginResponseSchema,
  platformVerifyOtpRequestSchema,
  platformSessionResponseSchema,
  platformOperatorSchema,
  listPlatformTenantsQuerySchema,
  listPlatformTenantsResponseSchema,
  platformTenantDetailSchema,
  createPlatformTenantRequestSchema,
  createPlatformTenantResponseSchema,
  updatePlatformTenantRequestSchema,
  updatePlatformTenantModulesRequestSchema,
  clinicModulesResponseSchema,
  suspendPlatformTenantRequestSchema,
  unsuspendPlatformTenantRequestSchema,
  changePlatformTenantCodeRequestSchema,
  changePlatformTenantCodeResponseSchema,
  resetTenantAdminPasswordResponseSchema,
  listPlatformAuditQuerySchema,
  listPlatformAuditResponseSchema,
  switchBranchRequestSchema,
  switchBranchResponseSchema,
  updateBranchRequestSchema,
} from '@nexamed/shared';

/**
 * Sinh `openapi/openapi.json` từ chính các Zod schema dùng chung ở `@nexamed/shared` — một
 * nguồn sự thật duy nhất cho request/response (đúng .claude/docs/coding-standards.md, không viết
 * lại validation theo trí nhớ). Không dùng `@nestjs/swagger` scan decorator vì hệ thống validate
 * bằng Zod trong controller (`schema.parse(body)`), không dùng DTO class + class-validator.
 *
 * Chạy: pnpm --filter @nexamed/api run openapi:generate (S1-09, xem docs/DECISIONS.md).
 * apps/web dùng file output này để sinh type qua `openapi-typescript` — không cần API đang chạy.
 */
const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

function envelope<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({ data: dataSchema, meta: z.object({}) });
}

const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

function jsonResponse(description: string, schema: z.ZodTypeAny) {
  return { description, content: { 'application/json': { schema } } };
}

function errorResponse(description: string) {
  return jsonResponse(description, errorEnvelopeSchema);
}

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/login',
  tags: ['auth'],
  summary: 'Đăng nhập bằng tenantId + username + password',
  request: { body: { content: { 'application/json': { schema: loginRequestSchema } } } },
  responses: {
    200: jsonResponse('Đăng nhập thành công', envelope(loginResponseSchema)),
    401: errorResponse('Sai tenantId/username/password'),
    423: errorResponse('Tài khoản đang bị khoá tạm sau nhiều lần đăng nhập sai'),
    403: errorResponse('Tài khoản đã bị vô hiệu hoá'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/refresh',
  tags: ['auth'],
  summary: 'Xoay vòng refresh token (đọc từ cookie httpOnly), cấp access token mới',
  responses: {
    200: jsonResponse('Refresh thành công', envelope(refreshResponseSchema)),
    401: errorResponse('Refresh token thiếu, sai, hết hạn, hoặc đã bị thu hồi'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout',
  tags: ['auth'],
  summary: 'Đăng xuất — thu hồi phiên refresh token hiện tại',
  responses: {
    200: jsonResponse('Đăng xuất thành công', envelope(logoutResponseSchema)),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/auth/me',
  tags: ['auth'],
  summary: 'Danh tính + vai trò của user đang đăng nhập (khôi phục phiên lúc reload trang)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(meResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/change-password',
  tags: ['auth'],
  summary: 'Tự đổi mật khẩu (mở rộng ADM-01) — dùng cho luồng bắt buộc đổi lần đầu (mustChangePassword) lẫn đổi tự nguyện, xác thực lại currentPassword',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: changePasswordRequestSchema } } } },
  responses: {
    200: jsonResponse('Đổi mật khẩu thành công', envelope(changePasswordResponseSchema)),
    401: errorResponse('Thiếu access token, sai currentPassword, hoặc tài khoản đã bị vô hiệu hoá'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/switch-branch',
  tags: ['auth'],
  summary: 'Đổi chi nhánh làm việc của phiên (docs/DECISIONS.md #231) — chỉ sang chi nhánh được gán; cần cookie refresh; cấp lại access token mang chi nhánh mới',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: switchBranchRequestSchema } } } },
  responses: {
    200: jsonResponse('Đổi chi nhánh thành công', envelope(switchBranchResponseSchema)),
    401: errorResponse('Thiếu access token hoặc cookie phiên'),
    403: errorResponse('Không được làm việc ở chi nhánh này (BRANCH_NOT_ASSIGNED)'),
  },
});

const branchIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/branches',
  tags: ['branch'],
  summary: 'Danh sách chi nhánh của công ty (kèm số nhân viên được gán)',
  security: [{ bearerAuth: [] }],
  request: { query: listBranchesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listBranchesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền branch.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/system/version',
  tags: ['system'],
  summary: 'Phiên bản phần mềm đang chạy (công khai, không cần đăng nhập) — phiên bản SemVer, mã bản dựng, kênh, chế độ triển khai, phiên bản cơ sở dữ liệu, ghi chú phát hành',
  responses: {
    200: jsonResponse('Thành công', envelope(systemVersionSchema)),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/system/update/status',
  tags: ['system'],
  summary: 'Trạng thái cập nhật phần mềm (#236, bước 2) — kết quả lần kiểm tra bản mới gần nhất, 5 lần kiểm tra gần đây. Chỉ có ở hệ thống một công ty (SaaS trả 404)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(softwareUpdateStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền software_update.read'),
    404: errorResponse('Hệ thống đang chạy chế độ SaaS'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/system/update/check',
  tags: ['system'],
  summary: '"Kiểm tra ngay" — hỏi máy chủ phát hành xem có bản mới không; ghi audit software_update.checked. Chưa cấu hình máy chủ phát hành thì chỉ trả trạng thái hiện tại',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(softwareUpdateStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền software_update.read'),
    404: errorResponse('Hệ thống đang chạy chế độ SaaS'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/public/tenant-context',
  tags: ['public'],
  summary: "Tra công ty theo tên miền phụ đang truy cập (công khai, chỉ chế độ SaaS) — web gọi trước màn đăng nhập khi config.json không có tenantId. Chế độ một công ty: 404",
  responses: {
    200: jsonResponse('Thành công', envelope(tenantContextResponseSchema)),
    404: errorResponse('Tên miền không ứng với công ty nào (TENANT_NOT_FOUND) hoặc đang ở chế độ một công ty'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/platform/auth/login',
  tags: ['platform'],
  summary: "Đăng nhập người vận hành, bước 1: mật khẩu → mã tạm cho bước OTP (chỉ trên tên miền quản trị SaaS)",
  request: { body: { content: { 'application/json': { schema: platformLoginRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(platformLoginResponseSchema)),
    401: errorResponse('Sai tên đăng nhập hoặc mật khẩu'),
    423: errorResponse('Tài khoản bị khoá tạm do nhập sai nhiều lần'),
    404: errorResponse('Không phải tên miền quản trị'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/platform/auth/verify-otp',
  tags: ['platform'],
  summary: "Đăng nhập người vận hành, bước 2: mã OTP 6 số → access token riêng (60 phút, không có refresh)",
  request: { body: { content: { 'application/json': { schema: platformVerifyOtpRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(platformSessionResponseSchema)),
    401: errorResponse('Mã tạm hoặc mã OTP không đúng/hết hạn'),
    423: errorResponse('Tài khoản bị khoá tạm'),
    404: errorResponse('Không phải tên miền quản trị'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/platform/auth/me',
  tags: ['platform'],
  summary: "Người vận hành hiện tại",
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(platformOperatorSchema)),
    401: errorResponse('Thiếu hoặc sai token người vận hành'),
    404: errorResponse('Không phải tên miền quản trị của hệ thống SaaS'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/platform/tenants',
  tags: ['platform'],
  summary: "Danh sách công ty khách hàng + số đếm vận hành (tài khoản, chi nhánh, đăng nhập gần nhất) — KHÔNG có dữ liệu bệnh nhân",
  security: [{ bearerAuth: [] }],
  request: { query: listPlatformTenantsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listPlatformTenantsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai token người vận hành'),
    404: errorResponse('Không phải tên miền quản trị của hệ thống SaaS'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/platform/tenants',
  tags: ['platform'],
  summary: "Tạo công ty (mã = tên miền phụ, đặt một lần) + tài khoản quản trị đầu tiên với mật khẩu tạm tự sinh (chỉ hiện một lần)",
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createPlatformTenantRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(createPlatformTenantResponseSchema)),
    409: errorResponse('Mã công ty đã được dùng (PLATFORM_TENANT_CODE_TAKEN)'),
    422: errorResponse('Mã công ty sai định dạng hoặc dành riêng cho hệ thống'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/platform/tenants/{id}',
  tags: ['platform'],
  summary: "Chi tiết một công ty (thông tin vận hành, trạng thái, số đếm)",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(platformTenantDetailSchema)),
    404: errorResponse('Không có công ty này'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/platform/tenants/{id}/modules',
  tags: ['platform'],
  summary: 'Bật/tắt gói chức năng bổ sung của công ty (#341) — gói không có trong danh sách bị tắt; ghi nhật ký của công ty và nhật ký vận hành',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: updatePlatformTenantModulesRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(platformTenantDetailSchema)),
    404: errorResponse('Không có công ty này'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/platform/tenants/{id}',
  tags: ['platform'],
  summary: "Sửa thông tin liên hệ + ghi chú nội bộ (khoá lạc quan theo version; không sửa được mã công ty)",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: updatePlatformTenantRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(platformTenantDetailSchema)),
    409: errorResponse('Dữ liệu đã đổi (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/platform/tenants/{id}/suspend',
  tags: ['platform'],
  summary: "Khoá công ty: bắt buộc lý do; chặn đăng nhập mới và đăng xuất ngay mọi phiên đang mở; dữ liệu giữ nguyên",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: suspendPlatformTenantRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(platformTenantDetailSchema)),
    409: errorResponse('Đã tạm ngưng hoặc dữ liệu đã đổi'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/platform/tenants/{id}/change-code',
  tags: ['platform'],
  summary: 'Đổi mã công ty: mã cũ chuyển hướng 90 ngày, mọi phiên đăng nhập của công ty bị thu hồi',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: changePlatformTenantCodeRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(changePlatformTenantCodeResponseSchema)),
    409: errorResponse('Mã đã có công ty dùng hoặc dữ liệu đã đổi'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/platform/tenants/{id}/unsuspend',
  tags: ['platform'],
  summary: "Mở khoá công ty",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: unsuspendPlatformTenantRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(platformTenantDetailSchema)),
    409: errorResponse('Công ty đang hoạt động hoặc dữ liệu đã đổi'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/platform/tenants/{id}/reset-admin-password',
  tags: ['platform'],
  summary: "Đặt lại mật khẩu tài khoản quản trị đầu tiên của công ty: mật khẩu tạm hiện một lần, buộc đổi khi đăng nhập, đăng xuất các phiên cũ",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(resetTenantAdminPasswordResponseSchema)),
    409: errorResponse('Công ty chưa có tài khoản quản trị đang hoạt động'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/platform/audit-logs',
  tags: ['platform'],
  summary: "Nhật ký vận hành nền tảng (toàn bộ hoặc theo công ty), mới nhất trước, phân trang con trỏ",
  security: [{ bearerAuth: [] }],
  request: { query: listPlatformAuditQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listPlatformAuditResponseSchema)),
    401: errorResponse('Thiếu hoặc sai token người vận hành'),
    404: errorResponse('Không phải tên miền quản trị của hệ thống SaaS'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/branches/report-scope-options',
  tags: ['branch'],
  summary: 'Chi nhánh để chọn ở bộ chọn Phạm vi của báo cáo tổng hợp — mọi chi nhánh của công ty, kể cả đã ngưng',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listBranchesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền company_report.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/branches',
  tags: ['branch'],
  summary: 'Thêm chi nhánh (mã CN tự sinh)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createBranchRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(branchSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền branch.manage'),
    409: errorResponse('Trùng tên chi nhánh (BRANCH_DUPLICATE_NAME)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/branches/{id}',
  tags: ['branch'],
  summary: 'Sửa/ngưng/khôi phục chi nhánh — bắt buộc kèm version; chi nhánh mặc định không ngưng được',
  security: [{ bearerAuth: [] }],
  request: { params: branchIdParams, body: { content: { 'application/json': { schema: updateBranchRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(branchSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền branch.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc công ty khác)'),
    409: errorResponse('version không khớp / trùng tên / ngưng chi nhánh mặc định'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/break-glass',
  tags: ['break-glass'],
  summary: 'Xin vượt quyền tạm thời — xác thực lại mật khẩu + lý do bắt buộc',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: breakGlassRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo phiên break-glass thành công', envelope(breakGlassResponseSchema)),
    401: errorResponse('Thiếu access token hoặc sai mật khẩu'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/by-phone',
  tags: ['patient'],
  summary: 'Tra trùng số điện thoại (cảnh báo mềm form Thêm/Sửa; chọn khách hàng ở trang Tiếp nhận) — khớp CHÍNH XÁC, SĐT được phép trùng',
  security: [{ bearerAuth: [] }],
  request: { query: patientByPhoneQuerySchema },
  responses: {
    200: jsonResponse('Thành công (mảng rỗng nếu chưa ai dùng SĐT này)', envelope(patientByPhoneResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

const patientIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/by-national-id',
  tags: ['patient'],
  summary: 'Tra trùng CCCD (màn hình "Tiếp nhận bệnh nhân") — khớp CHÍNH XÁC, CCCD là duy nhất trong tenant',
  security: [{ bearerAuth: [] }],
  request: { query: patientByNationalIdQuerySchema },
  responses: {
    200: jsonResponse('Thành công (mảng rỗng nếu chưa ai dùng CCCD này)', envelope(patientByNationalIdResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients',
  tags: ['patient'],
  summary: 'Tạo hồ sơ bệnh nhân (PAT-01)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createPatientRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(patientDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.create'),
    409: errorResponse('Trùng số CCCD/CMND với bệnh nhân khác trong tenant'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients',
  tags: ['patient'],
  summary: 'Danh sách bệnh nhân, phân trang cursor (PAT-02)',
  security: [{ bearerAuth: [] }],
  request: { query: listPatientsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listPatientsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/check-duplicate',
  tags: ['patient'],
  summary: 'Kiểm tra nghi trùng tên + ngày sinh trước khi tạo hồ sơ mới (PAT-03, chỉ cảnh báo)',
  security: [{ bearerAuth: [] }],
  request: { query: checkPatientDuplicateQuerySchema },
  responses: {
    200: jsonResponse('Thành công (mảng rỗng nếu không nghi trùng)', envelope(checkPatientDuplicateResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{id}',
  tags: ['patient'],
  summary: 'Chi tiết một hồ sơ bệnh nhân (kèm CCCD đã giải mã)',
  security: [{ bearerAuth: [] }],
  request: { params: patientIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(patientDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read (có thể xin break-glass)'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/patients/{id}',
  tags: ['patient'],
  summary: 'Sửa hồ sơ bệnh nhân — bắt buộc kèm version hiện có (optimistic locking)',
  security: [{ bearerAuth: [] }],
  request: {
    params: patientIdParams,
    body: { content: { 'application/json': { schema: updatePatientRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(patientDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.update (có thể xin break-glass)'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (dữ liệu đã đổi) hoặc trùng CCCD với bệnh nhân khác'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{id}/photo',
  tags: ['patient'],
  summary: 'Upload/thay ảnh đại diện (docs/DECISIONS.md #034) — chỉ JPG/PNG (kiểm magic byte), tối đa 3MB, kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: patientIdParams,
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({
            file: z.string().openapi({ format: 'binary', description: 'Ảnh JPG hoặc PNG' }),
            version: z.coerce.number().int().positive(),
          }),
        },
      },
    },
  },
  responses: {
    200: jsonResponse('Upload thành công, trả hồ sơ kèm photoUrl mới', envelope(patientDetailSchema)),
    400: errorResponse('Sai định dạng ảnh (PATIENT_INVALID_PHOTO) hoặc quá 3MB'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.update (có thể xin break-glass)'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/merge',
  tags: ['patient'],
  summary: 'Gộp hồ sơ trùng (S5-06, PAT-04) — chuyển encounter + tiền sử có cấu trúc từ sourceId sang targetId, không xoá sourceId',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: mergePatientsRequestSchema } } } },
  responses: {
    200: jsonResponse('Gộp thành công', envelope(mergePatientsResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ (ví dụ tự gộp chính nó)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.merge (chỉ clinic_admin)'),
    404: errorResponse('Không tìm thấy hồ sơ nguồn/đích (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('Hồ sơ nguồn hoặc đích đã bị gộp trước đó (PATIENT_ALREADY_MERGED), hoặc ví tạm ứng vừa có thao tác khác cùng lúc (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/appointments',
  tags: ['appointment'],
  summary: 'Đặt lịch hẹn (APP-02) — chặn trùng khung giờ cùng bác sĩ ở tầng DB (APP-03)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createAppointmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(appointmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.create, hoặc bác sĩ (scope personal) cố đặt hộ bác sĩ khác'),
    409: errorResponse('Trùng khung giờ với lịch hẹn khác của cùng bác sĩ (APPOINTMENT_SLOT_CONFLICT)'),
    422: errorResponse('Bệnh nhân/bác sĩ/phòng không tồn tại hoặc thuộc tenant khác'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/appointments',
  tags: ['appointment'],
  summary: 'Danh sách lịch hẹn, phân trang cursor (APP-01)',
  security: [{ bearerAuth: [] }],
  request: { query: listAppointmentsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listAppointmentsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/appointments/doctors',
  tags: ['appointment'],
  summary: 'Danh sách bác sĩ (S2-09, màn hình lịch hẹn) — chiếu tối thiểu, gắn quyền appointment.read thay vì user_account.read',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listDoctorsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/appointments/schedule-config',
  tags: ['appointment'],
  summary: 'Giờ làm việc + độ dài slot (S2-09) — cùng dữ liệu GET /clinic-settings nhưng gắn quyền appointment.read',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(clinicSettingsSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/appointments/doctor-work-shifts',
  tags: ['appointment'],
  summary: '"Đăng ký ca làm việc" Giai đoạn 2 — ca đã đăng ký của toàn bộ bác sĩ active cho 1 ngày (lưới Lịch hẹn), gắn quyền appointment.read',
  security: [{ bearerAuth: [] }],
  request: { query: doctorWorkShiftsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(doctorWorkShiftsForDateResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/appointments/lookup',
  tags: ['appointment'],
  summary: 'Tra cứu theo SĐT lúc đặt lịch — tự điền tên, cảnh báo spam theo số lần huỷ (docs/DECISIONS.md #032)',
  security: [{ bearerAuth: [] }],
  request: { query: appointmentPhoneLookupQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(appointmentPhoneLookupResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.read'),
  },
});

const appointmentIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/appointments/{id}',
  tags: ['appointment'],
  summary: 'Chi tiết một lịch hẹn',
  security: [{ bearerAuth: [] }],
  request: { params: appointmentIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(appointmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.read (có thể xin break-glass)'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal của bác sĩ)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/appointments/{id}/cancel',
  tags: ['appointment'],
  summary: 'Huỷ lịch hẹn (APP-04) — bắt buộc lý do, kèm version hiện có (optimistic locking)',
  security: [{ bearerAuth: [] }],
  request: {
    params: appointmentIdParams,
    body: { content: { 'application/json': { schema: cancelAppointmentRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Huỷ thành công', envelope(appointmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.cancel'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal của bác sĩ)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc lịch không còn ở trạng thái SCHEDULED (APPOINTMENT_NOT_CANCELLABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/appointments/{id}/no-show',
  tags: ['appointment'],
  summary: 'Đánh dấu "Không đến" thủ công (S5-07, APP-05) — dùng khi tenant tắt tự động đánh dấu (noShowAutoEnabled=false)',
  security: [{ bearerAuth: [] }],
  request: {
    params: appointmentIdParams,
    body: { content: { 'application/json': { schema: markNoShowRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Đánh dấu thành công', envelope(appointmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.cancel'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal của bác sĩ)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc lịch không còn ở trạng thái SCHEDULED (APPOINTMENT_NOT_CANCELLABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/appointments/{id}/reveal-for-checkin',
  tags: ['appointment'],
  summary:
    'Mở đủ thông tin lịch hẹn để Tiếp nhận (#323) — dành cho vai trò chỉ xem chi tiết lịch do mình tạo; ghi nhật ký appointment.revealed',
  security: [{ bearerAuth: [] }],
  request: { params: appointmentIdParams },
  responses: {
    200: jsonResponse('Thông tin đầy đủ của lịch hẹn', envelope(appointmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant hoặc chi nhánh khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/appointments/{id}/reschedule',
  tags: ['appointment'],
  summary:
    'Dời lịch hẹn (2026-08-18) — lịch cũ chuyển RESCHEDULED, tạo lịch MỚI cho ngày/giờ/bác sĩ đã chọn (kế thừa phòng/thời lượng/nguồn từ lịch cũ), trả về lịch MỚI',
  security: [{ bearerAuth: [] }],
  request: {
    params: appointmentIdParams,
    body: { content: { 'application/json': { schema: rescheduleAppointmentRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Dời lịch thành công — trả về lịch hẹn mới đã tạo', envelope(appointmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.update, hoặc bác sĩ (scope personal) cố dời lịch cho bác sĩ khác'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal của bác sĩ)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), lịch không còn SCHEDULED (APPOINTMENT_NOT_CANCELLABLE), hoặc lịch mới trùng khung giờ khác của cùng bác sĩ (APPOINTMENT_SLOT_CONFLICT)'),
    422: errorResponse('Bác sĩ không tồn tại hoặc thuộc tenant khác'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/appointments/{id}',
  tags: ['appointment'],
  summary: 'Sửa lịch hẹn TRONG NGÀY (2026-08-18) — đổi giờ/bác sĩ/phòng/thời lượng tại chỗ, cùng id, không đổi ngày (khác POST :id/reschedule)',
  security: [{ bearerAuth: [] }],
  request: {
    params: appointmentIdParams,
    body: { content: { 'application/json': { schema: editAppointmentRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa lịch thành công', envelope(appointmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.update, hoặc bác sĩ (scope personal) cố sửa lịch cho bác sĩ khác'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal của bác sĩ)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), lịch không còn SCHEDULED (APPOINTMENT_NOT_CANCELLABLE), hoặc trùng khung giờ khác của cùng bác sĩ (APPOINTMENT_SLOT_CONFLICT)'),
    422: errorResponse('Bác sĩ/phòng không tồn tại hoặc thuộc tenant khác'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/reception/check-in',
  tags: ['reception'],
  summary: 'Tiếp nhận — check-in (Sprint 3): tạo lượt khám (encounter) + chuyển lịch hẹn sang CONVERTED, atomic. patientId đã resolve xong ở web (tìm/tạo trước)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: checkInRequestSchema } } } },
  responses: {
    200: jsonResponse('Check-in thành công', envelope(encounterSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.create'),
    404: errorResponse('Không tìm thấy lịch hẹn (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal) hoặc patientId không hợp lệ'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), lịch không còn SCHEDULED (APPOINTMENT_NOT_CANCELLABLE), hoặc đã check-in trước đó (ENCOUNTER_ALREADY_EXISTS)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/reception/direct',
  tags: ['reception'],
  summary: '"Tiếp nhận bệnh nhân" — tạo lượt khám (encounter) trực tiếp, KHÔNG qua lịch hẹn (khách đến thẳng phòng khám)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: registerReceptionRequestSchema } } } },
  responses: {
    200: jsonResponse('Tiếp nhận thành công', envelope(encounterSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.create'),
    404: errorResponse('patientId/doctorId không hợp lệ hoặc thuộc tenant khác'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reception/list',
  tags: ['reception'],
  summary: '"Danh sách tiếp nhận" (mặc định) / "Hàng đợi khám" (kèm doctorId) — CHỈ encounter đã tiếp nhận trong ngày, KHÔNG gồm lịch hẹn chưa đến',
  security: [{ bearerAuth: [] }],
  request: { query: receptionListQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(receptionListResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read'),
  },
});

const encounterIdParams = z.object({ encounterId: z.string().uuid() });

registry.registerPath({
  method: 'post',
  path: '/api/v1/reception/encounters/{encounterId}/vital-signs',
  tags: ['reception'],
  summary: 'Nhập sinh hiệu (REC-02) — luôn cho lưu, warnings chỉ để cảnh báo ngoài ngưỡng theo tuổi (REC-03), không chặn',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterIdParams,
    body: { content: { 'application/json': { schema: recordVitalSignRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Lưu thành công, kèm warnings[] nếu có chỉ số ngoài ngưỡng', envelope(vitalSignResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vital_sign.create'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Lượt khám không còn ở trạng thái CHECKED_IN (ENCOUNTER_NOT_CHECKED_IN)'),
  },
});

const encounterActionIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/patient-clinical-summary',
  tags: ['encounter'],
  summary: 'Trang "Hồ sơ bệnh nhân" — tổng lượt khám COMPLETED, lần gần nhất, sinh hiệu 5 lượt gần nhất (đầy đủ mọi bác sĩ, không giới hạn personal)',
  security: [{ bearerAuth: [] }],
  request: { query: patientClinicalSummaryQuerySchema },
  responses: {
    200: jsonResponse('Thành công (0/null/[] nếu bệnh nhân chưa có lượt khám nào, hoặc thuộc tenant khác)', envelope(patientClinicalSummaryResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/by-patient/{patientId}/history',
  tags: ['encounter'],
  summary: 'Tab "Lịch sử khám chữa bệnh" ở hồ sơ bệnh nhân — danh sách lượt khám (mới nhất trước, cursor), nội dung lâm sàng/chi phí chỉ gửi khi actor có encounter.read_clinical/invoice.read',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), query: listPatientEncounterHistoryQuerySchema },
  responses: {
    200: jsonResponse('Thành công (danh sách rỗng nếu bệnh nhân chưa có lượt khám, hoặc thuộc tenant khác)', envelope(patientEncounterHistoryResponseSchema)),
    400: errorResponse('patientId/tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/by-patient/{patientId}/vital-trend',
  tags: ['encounter'],
  summary: '"Diễn biến" ở màn khám, tab Sinh hiệu — sinh hiệu theo thời gian của bệnh nhân qua mọi lượt khám còn hiệu lực (mới nhất trước, mọi chi nhánh) kèm dải bình thường (null với dưới 13 tuổi); ghi nhật ký xem',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(patientVitalTrendResponseSchema)),
    400: errorResponse('patientId không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
    404: errorResponse('Bệnh nhân không có trong công ty'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/by-patient/{patientId}/progress-print',
  tags: ['encounter'],
  summary: 'Ghi nhật ký "In biểu đồ diễn biến" của bệnh nhân (loại + số biểu đồ, không chứa giá trị)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: recordPatientProgressPrintRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã ghi', envelope(z.object({ ok: z.boolean() }))),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
    404: errorResponse('Bệnh nhân không có trong công ty'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/start',
  tags: ['encounter'],
  summary: '"Bắt đầu khám" — CHECKED_IN → IN_CONSULTATION, chỉ bác sĩ phụ trách chính lượt khám (data_scope=personal)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: startConsultationRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.update'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Chuyển trạng thái không hợp lệ (ENCOUNTER_INVALID_TRANSITION) hoặc version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/cancel',
  tags: ['encounter'],
  summary: '"Bỏ về" — CHECKED_IN → CANCELLED, bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: cancelEncounterRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.cancel'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Chuyển trạng thái không hợp lệ (ENCOUNTER_INVALID_TRANSITION) hoặc version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/release',
  tags: ['encounter'],
  summary: '#085 "Trả về hàng chờ" — IN_CONSULTATION → CHECKED_IN, nhả doctorId (bác sĩ nhận nhầm ca/bận đột xuất)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: releaseEncounterRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.update'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Chuyển trạng thái không hợp lệ (ENCOUNTER_INVALID_TRANSITION) hoặc version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/encounters/{id}/reassign',
  tags: ['encounter'],
  summary: '"Trung tâm Điều phối Tiếp nhận" — lễ tân đổi bác sĩ/Khoa phụ trách, chỉ khi còn CHECKED_IN',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: reassignEncounterRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterSummarySchema)),
    400: errorResponse('Thiếu cả doctorId lẫn departmentId'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.reassign'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Không còn CHECKED_IN (ENCOUNTER_NOT_REASSIGNABLE) hoặc version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/consultation',
  tags: ['encounter'],
  summary: 'Màn hình khám (S3-05) — gộp tiền sử + dị ứng + sinh hiệu + chẩn đoán + ghi chú SOAP trong một request',
  security: [{ bearerAuth: [] }],
  request: { params: encounterActionIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(consultationDetailResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/medical-record/paraclinical',
  tags: ['encounter'],
  summary: 'Kết quả cận lâm sàng ĐÃ DUYỆT của lượt khám (kèm chỉ số) cho mục V của tab Hồ sơ bệnh án — không có giá/tiền, ghi nhật ký xem',
  security: [{ bearerAuth: [] }],
  request: { params: encounterActionIdParams },
  responses: {
    200: jsonResponse('Thành công (rỗng nếu lượt khám không có kết quả đã duyệt)', envelope(medicalRecordParaclinicalResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, chi nhánh khác khi chưa hoàn tất, hoặc ngoài scope personal)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/prescription-print-info',
  tags: ['encounter'],
  summary: 'Thông tin bệnh nhân in thêm trên đơn thuốc (mã BN, CCCD giải mã nếu có quyền xem hồ sơ bệnh nhân, địa chỉ, SĐT, cân nặng, tháng tuổi, người thân), ghi nhật ký xem; `forPrint=true` khi bấm In thì trả chẩn đoán đủ',
  security: [{ bearerAuth: [] }],
  request: { params: encounterActionIdParams, query: prescriptionPrintInfoQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionPrintInfoSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài scope personal)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/diagnoses',
  tags: ['encounter'],
  summary: 'Thay thế toàn bộ danh sách chẩn đoán của lượt khám — bắt buộc đúng 1 chẩn đoán chính (PRIMARY)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: saveDiagnosesRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(saveDiagnosesResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ (ví dụ không đúng một PRIMARY)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền diagnosis.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Lượt khám không ở trạng thái đang khám (ENCOUNTER_NOT_IN_CONSULTATION), hoặc đã ký (CLINICAL_RECORD_ALREADY_SIGNED — dùng .../diagnoses/amend)'),
    422: errorResponse('Không đúng một chẩn đoán chính (DIAGNOSIS_PRIMARY_REQUIRED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/diagnosis-suggestions',
  tags: ['encounter'],
  summary: 'Gợi ý mã ICD-10 từ nội dung ô "Chẩn đoán" — chỉ ĐỀ XUẤT (tối đa 3 mã/cụm bệnh, có trong danh mục BYT), không ghi dữ liệu. POST để nội dung chẩn đoán không lọt vào URL/access log. groups rỗng khi tenant chưa bật, ô trống, hoặc lượt khám không còn đang khám.',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: diagnosisSuggestionRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(diagnosisSuggestionResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ (text vượt 1000 ký tự)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền diagnosis.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/clinical-note',
  tags: ['encounter'],
  summary: 'Lưu cả 6 mục ghi chú khám trong một request — bản nháp, chưa ký (ENC-04, Sprint 5)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: saveClinicalNoteRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(clinicalNoteResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinical_note.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Lượt khám không ở trạng thái đang khám, version một mục không khớp (CONCURRENT_MODIFICATION), hoặc đã ký (CLINICAL_RECORD_ALREADY_SIGNED — dùng .../clinical-note/amend)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/diagnoses/amend',
  tags: ['encounter'],
  summary: '"Đính chính chẩn đoán" (Sprint 5, S5-02/03) — chỉ khi đã ký (status=COMPLETED), bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: amendDiagnosesRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(saveDiagnosesResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ (ví dụ thiếu lý do đính chính, không đúng một PRIMARY)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền diagnosis.sign'),
    404: errorResponse('Không tìm thấy, hoặc lượt khám chưa hoàn tất (chưa ký)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/clinical-note/amend',
  tags: ['encounter'],
  summary: '"Đính chính ghi chú khám" (Sprint 5, S5-02/03) — chỉ khi đã ký, chỉ sửa đúng section đổi nội dung',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: amendClinicalNoteRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(clinicalNoteResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ (ví dụ thiếu lý do đính chính)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinical_note.sign'),
    404: errorResponse('Không tìm thấy, hoặc lượt khám chưa hoàn tất (chưa ký)'),
    409: errorResponse('version một section không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/complete',
  tags: ['encounter'],
  summary: '"Hoàn tất khám" — IN_CONSULTATION → COMPLETED, chỉ yêu cầu đúng một chẩn đoán chính. Ký hồ sơ khám (chẩn đoán + ghi chú) ngay trong cùng transaction (Sprint 5, S5-02/03)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: completeConsultationRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.update'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Chuyển trạng thái không hợp lệ (ENCOUNTER_INVALID_TRANSITION) hoặc version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Không đúng một chẩn đoán chính (DIAGNOSIS_PRIMARY_REQUIRED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/prescription/warnings/acknowledge',
  tags: ['encounter'],
  summary: 'Bỏ qua (hoặc bật lại) cảnh báo trùng hoạt chất cho đơn NHÁP hiện tại — chốt #228',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: acknowledgePrescriptionWarningRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công — trả đơn thuốc sau khi cập nhật', envelope(prescriptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.create'),
    404: errorResponse('Không tìm thấy lượt khám hoặc chưa có đơn nháp'),
    409: errorResponse('Đơn đã ký (PRESCRIPTION_ALREADY_SIGNED), lượt khám không ở trạng thái cho phép, hoặc version cũ (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Không phải cảnh báo trùng hoạt chất đang hiển thị (PRESCRIPTION_WARNING_NOT_ACKNOWLEDGEABLE)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/prescription-items',
  tags: ['encounter'],
  summary: 'Kê đơn (Sprint 4) — thay thế toàn bộ dòng thuốc của đơn NHÁP hiện tại (tạo đơn nháp nếu chưa có)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: savePrescriptionItemsRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('Lượt khám không ở trạng thái đang khám, hoặc đơn đã ký (PRESCRIPTION_ALREADY_SIGNED)'),
    422: errorResponse('Chưa có chẩn đoán chính (PRESCRIPTION_REQUIRES_DIAGNOSIS)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/prescription/narcotic-commitment',
  tags: ['encounter'],
  summary: 'Xem cam kết sử dụng thuốc gây nghiện của đơn “N”, đủ số giấy tờ để in (có ghi nhật ký xem)',
  security: [{ bearerAuth: [] }],
  request: { params: encounterActionIdParams },
  responses: {
    200: jsonResponse('Thành công; null khi chưa lập', envelope(narcoticCommitmentResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.create'),
    404: errorResponse('Không tìm thấy lượt khám hoặc chưa có đơn'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/prescription/narcotic-commitment',
  tags: ['encounter'],
  summary: 'Lập hoặc sửa cam kết sử dụng thuốc gây nghiện (Phụ lục IV, Thông tư 26/2025)',
  security: [{ bearerAuth: [] }],
  request: { params: encounterActionIdParams, body: { content: { 'application/json': { schema: saveNarcoticCommitmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(narcoticCommitmentResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.create'),
    404: errorResponse('Không tìm thấy lượt khám hoặc chưa có đơn'),
    400: errorResponse('Dữ liệu không hợp lệ, ngày ký sau hôm nay, hoặc tệp đính kèm không thuộc bệnh nhân này'),
    409: errorResponse('Người khác vừa sửa (CONCURRENT_MODIFICATION), hoặc đơn đã ký (PRESCRIPTION_ALREADY_SIGNED)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/prescription/required-info',
  tags: ['encounter'],
  summary: 'Bổ sung thông tin còn thiếu để ký đơn theo Thông tư 26/2025 (nơi cư trú, cân nặng, người đưa trẻ, thời hạn điều trị)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: savePrescriptionRequiredInfoRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công — trả đơn thuốc sau khi cập nhật', envelope(prescriptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.create; gửi địa chỉ cần thêm patient.update, cân nặng cần thêm vital_sign.create'),
    404: errorResponse('Không tìm thấy lượt khám hoặc chưa có đơn'),
    409: errorResponse('Hồ sơ vừa được người khác sửa (CONCURRENT_MODIFICATION), hoặc đơn đã ký (PRESCRIPTION_ALREADY_SIGNED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/prescription/previous',
  tags: ['encounter'],
  summary: '"Sao chép đơn thuốc lần khám trước" — đơn ĐÃ KÝ gần nhất của cùng bệnh nhân, khác lượt khám này',
  security: [{ bearerAuth: [] }],
  request: { params: encounterActionIdParams },
  responses: {
    200: jsonResponse('Thành công (null nếu chưa từng có đơn nào trước đó)', envelope(previousPrescriptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.create'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/prescription/sign',
  tags: ['encounter'],
  summary: 'Ký đơn thuốc NHÁP hiện tại — chữ ký logic, sau khi ký đơn bất biến (trigger C8)',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: signPrescriptionRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.sign'),
    404: errorResponse('Không tìm thấy đơn nháp để ký (không tồn tại, đã ký, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Đơn chưa có dòng thuốc nào (PRESCRIPTION_EMPTY)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/prescription/print',
  tags: ['encounter'],
  summary: 'In đơn thuốc (PRE-04) — ghi nhận printedAt, idempotent',
  security: [{ bearerAuth: [] }],
  request: { params: encounterActionIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.print'),
    404: errorResponse('Không tìm thấy đơn đã ký để in'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/prescription/amend',
  tags: ['encounter'],
  summary: '"Sửa đơn" — đính chính đơn đã ký, tạo đơn mới đã ký ngay, bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: {
    params: encounterActionIdParams,
    body: { content: { 'application/json': { schema: amendPrescriptionRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.sign'),
    404: errorResponse('Không có đơn đã ký để đính chính'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Danh sách dòng thuốc rỗng (PRESCRIPTION_EMPTY)'),
  },
});

const billingEncounterIdParams = z.object({ encounterId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/billing/invoices',
  tags: ['billing'],
  summary: '"Thu ngân" — danh sách phiếu thu trong ngày + tổng kết cuối ngày (BIL-04)',
  security: [{ bearerAuth: [] }],
  request: { query: listBillingInvoicesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listBillingInvoicesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/billing/invoices/{encounterId}',
  tags: ['billing'],
  summary: 'Chi tiết phiếu thu của 1 lượt khám — null nếu không có dòng dịch vụ nào có giá (không có gì để thu)',
  security: [{ bearerAuth: [] }],
  request: { params: billingEncounterIdParams, query: getBillingInvoiceQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/pay',
  tags: ['billing'],
  summary: '"Thu tiền" (BIL-03) — đánh dấu Đã thu + phương thức thanh toán',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: markInvoicePaidRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.update'),
    404: errorResponse('Không có phiếu thu cho lượt khám này (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION) hoặc đã đánh dấu Đã thu trước đó (INVOICE_ALREADY_PAID)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/revert-payment',
  tags: ['billing'],
  summary: '"Đánh dấu chưa thu" (huỷ nhầm) — bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: revertInvoicePaymentRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Thiếu lý do'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.update'),
    404: errorResponse('Không có phiếu thu cho lượt khám này'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION) hoặc chưa từng đánh dấu Đã thu (INVOICE_NOT_PAID)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/refund',
  tags: ['billing'],
  summary: '#085 "Hoàn tiền" cho lượt khám đã huỷ, quyền riêng invoice.refund — chỉ hoàn TOÀN PHẦN, bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: refundInvoiceRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Thiếu lý do'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.refund'),
    404: errorResponse('Không có phiếu thu cho lượt khám này'),
    409: errorResponse(
      'version không khớp (CONCURRENT_MODIFICATION) hoặc chưa đủ điều kiện hoàn tiền — phiếu chưa PAID hoặc lượt khám chưa huỷ (INVOICE_NOT_REFUNDABLE)',
    ),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/refund-items',
  tags: ['billing'],
  summary:
    '#203 Hoàn tiền MỘT PHẦN theo từng dòng thuốc (khách trả thuốc, lượt khám vẫn bình thường), quyền riêng invoice.refund_drug — số tiền hoàn server tự tính, hoàn về ví trước; tuỳ chọn nhập lại kho từng dòng',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: refundInvoiceItemsRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Thiếu lý do / không chọn dòng nào'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.refund_drug'),
    404: errorResponse('Không có hoá đơn này thuộc lượt khám'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), phiếu chưa thu (INVOICE_NOT_REFUNDABLE) hoặc đã đóng (INVOICE_CLOSED)'),
    422: errorResponse('Dòng không phải thuốc (INVOICE_LINE_NOT_REFUNDABLE), vượt số lượng còn hoàn được (INVOICE_REFUND_QUANTITY_EXCEEDED), hoặc tổng hoàn 0đ (INVOICE_REFUND_ZERO_AMOUNT)'),
  },
});

// "Khách không làm dịch vụ" ở quầy thu ngân (#280) — module clinical-order, tiền tố billing/invoices.
registry.registerPath({
  method: 'get',
  path: '/api/v1/billing/invoices/{encounterId}/service-decline',
  tags: ['billing'],
  summary: '#280 Xem trước hộp thoại "Khách không làm dịch vụ": dịch vụ liên quan tới phiếu + dòng nào bỏ được / vì sao không (quyền invoice.cancel_service)',
  security: [{ bearerAuth: [] }],
  request: { params: billingEncounterIdParams, query: declinePreviewQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(serviceDeclinePreviewSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.cancel_service'),
    404: errorResponse('Phiếu không thuộc lượt khám / chi nhánh này'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/service-decline/quote',
  tags: ['billing'],
  summary: '#280 Báo giá: số tiền giảm khỏi phiếu / hoàn lại khách / khách phải trả thêm — chỉ đọc, cùng nguồn tính với xác nhận (web không tự cộng trừ)',
  security: [{ bearerAuth: [] }],
  request: { params: billingEncounterIdParams, body: { content: { 'application/json': { schema: declineQuoteRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(serviceDeclineQuoteSchema)),
    400: errorResponse('Dịch vụ không thuộc phiếu này / không chọn dòng nào'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.cancel_service'),
    404: errorResponse('Phiếu không thuộc lượt khám / chi nhánh này'),
    409: errorResponse('Có dòng không bỏ được (SERVICE_DECLINE_BLOCKED) hoặc phiếu đã đóng (INVOICE_CLOSED)'),
  },
});

// Hoàn tiền mũi tiêm lẻ "Không tiêm" ở quầy thu ngân (#341 lát 4d) — module vaccine, tiền tố billing/invoices; chỉ khi công ty bật gói Tiêm chủng.
registry.registerPath({
  method: 'get',
  path: '/api/v1/billing/invoices/{encounterId}/vaccination-refund',
  tags: ['billing'],
  summary: '#341 lát 4d Xem trước hộp thoại "Hoàn tiền tiêm chủng": mũi tiêm lẻ của hoá đơn + dòng nào hoàn được / vì sao không + các phương thức "Hoàn về" (quyền invoice.cancel_service)',
  security: [{ bearerAuth: [] }],
  request: { params: billingEncounterIdParams, query: vaccinationRefundPreviewQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinationRefundPreviewSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.cancel_service hoặc công ty chưa bật gói Tiêm chủng'),
    404: errorResponse('Phiếu không thuộc lượt khám / chi nhánh này'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/vaccination-refund',
  tags: ['billing'],
  summary:
    '#341 lát 4d Hoàn tiền mũi tiêm lẻ "Không tiêm" đã thu: số tiền máy chủ tự tính từ phần tiền thật của dòng; "Hoàn về" = phương thức đã thu còn đủ tiền hoặc AUTO (tự chia, ví trước). Ghi sổ quỹ + nhật ký, quyền invoice.cancel_service',
  security: [{ bearerAuth: [] }],
  request: { params: billingEncounterIdParams, body: { content: { 'application/json': { schema: vaccinationRefundRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Không chọn dòng nào / mũi không thuộc hoá đơn này'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.cancel_service hoặc công ty chưa bật gói Tiêm chủng'),
    404: errorResponse('Phiếu không thuộc lượt khám / chi nhánh này'),
    409: errorResponse('invoiceVersion không khớp (CONCURRENT_MODIFICATION), dòng không hoàn được (VACCINATION_REFUND_BLOCKED) hoặc phiếu đã đóng (INVOICE_CLOSED)'),
    422: errorResponse('Phương thức "Hoàn về" không đủ tiền (INVOICE_REFUND_METHOD_INSUFFICIENT) hoặc số tiền hoàn bằng 0'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/service-decline',
  tags: ['billing'],
  summary:
    '#280 Khách không làm dịch vụ: phiếu CHƯA THU → gỡ dòng + trừ tiền; phiếu ĐÃ THU → hoàn tiền theo phương thức đã thu (không nhập lại kho). Dòng chỉ định → CANCELLED kèm lý do (không xoá), quyền invoice.cancel_service',
  security: [{ bearerAuth: [] }],
  request: { params: billingEncounterIdParams, body: { content: { 'application/json': { schema: declineServicesRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Thiếu lý do / không chọn dòng nào / dịch vụ không thuộc phiếu'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.cancel_service'),
    404: errorResponse('Phiếu không thuộc lượt khám / chi nhánh này'),
    409: errorResponse('invoiceVersion không khớp (CONCURRENT_MODIFICATION), dòng không bỏ được (SERVICE_DECLINE_BLOCKED) hoặc phiếu đã đóng (INVOICE_CLOSED)'),
    422: errorResponse('Lý do không có trong danh mục hoặc đã bị ẩn (SERVICE_DECLINE_REASON_INVALID)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/save-draft',
  tags: ['billing'],
  summary: '"Lưu tạm" (F8) — lưu phương thức/tiền khách đưa đang nhập dở, chưa đánh dấu Đã thu',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: saveInvoiceDraftRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.update'),
    404: errorResponse('Không có phiếu thu cho lượt khám này'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/print',
  tags: ['billing'],
  summary: 'In phiếu thu (BIL-02, dùng chung hạ tầng in với PRE-04) — ghi nhận printedAt, idempotent',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { required: false, content: { 'application/json': { schema: printInvoiceRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.print'),
    404: errorResponse('Không có phiếu thu cho lượt khám này'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/print-combined',
  tags: ['billing'],
  summary: 'Phiếu thu tổng hợp — dữ liệu in gộp MỌI phiếu thu chưa huỷ của lượt khám, đồng thời ghi nhận printedAt cho từng phiếu',
  security: [{ bearerAuth: [] }],
  request: { params: billingEncounterIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(combinedInvoicePrintResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.print'),
    404: errorResponse('Lượt khám không có phiếu thu nào còn hiệu lực'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/pay-batch',
  tags: ['billing'],
  summary: 'Thu GỘP nhiều phiếu chờ thu của một lượt khám trong một transaction, mỗi phiếu một dòng thu riêng',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: payInvoiceBatchRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Các phiếu vừa thu + tổng', envelope(combinedInvoicePrintResponseSchema)),
    400: errorResponse('Danh sách phiếu trống/trùng, hoặc thiếu phương thức cho phần còn lại khi trả hỗn hợp'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.update'),
    404: errorResponse('Có phiếu không thuộc lượt khám này'),
    409: errorResponse('Một phiếu đã thu/đã đóng sổ/lệch version, hoặc ví không đủ (WALLET_INSUFFICIENT_BALANCE) — không phiếu nào được thu'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/topup-and-pay-batch',
  tags: ['billing'],
  summary: 'Nạp thêm vào ví rồi trừ ví cho nhiều phiếu chờ thu của một lượt khám, cùng một transaction',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: topUpAndPayInvoiceBatchRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Các phiếu vừa thu + tổng', envelope(combinedInvoicePrintResponseSchema)),
    400: errorResponse('Danh sách phiếu trống/trùng, hoặc thiếu phương thức cho phần còn lại khi trả hỗn hợp'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_wallet.topup'),
    404: errorResponse('Có phiếu không thuộc lượt khám này'),
    409: errorResponse('Một phiếu đã thu/đã đóng sổ/lệch version, hoặc ví không đủ (WALLET_INSUFFICIENT_BALANCE) — không phiếu nào được thu'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/pay-with-wallet',
  tags: ['billing'],
  summary: 'Ví tạm ứng — trừ số dư ví HIỆN CÓ (không nạp thêm), cùng quyền invoice.update như "pay"',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: payInvoiceWithWalletRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Thiếu phương thức cho phần còn lại khi trả hỗn hợp'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.update'),
    404: errorResponse('Không có phiếu thu cho lượt khám này'),
    409: errorResponse('version không khớp, phiếu đã thu/đã đóng sổ, hoặc số dư ví không đủ (WALLET_INSUFFICIENT_BALANCE, kèm details.shortfall)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/topup-and-pay-with-wallet',
  tags: ['billing'],
  summary: 'Ví tạm ứng — nạp thêm vào ví TRƯỚC rồi trừ ngay trong CÙNG transaction (Luồng "Nạp phần thiếu"/"Nạp mức chuẩn"), quyền riêng patient_wallet.topup',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: topUpAndPayInvoiceWithWalletRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Thiếu phương thức cho phần còn lại khi trả hỗn hợp, hoặc chưa có quỹ nào để nhận tiền'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_wallet.topup'),
    404: errorResponse('Không có phiếu thu cho lượt khám này'),
    409: errorResponse('version không khớp, phiếu đã thu/đã đóng sổ, hoặc ví đã khoá (WALLET_CLOSED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/billing/invoices/{encounterId}/discount',
  tags: ['billing'],
  summary: 'Chiết khấu (Toàn hoá đơn hoặc Từng dịch vụ) — chỉ sửa được khi phiếu còn UNPAID, bắt buộc lý do, cùng quyền invoice.update như "pay"',
  security: [{ bearerAuth: [] }],
  request: {
    params: billingEncounterIdParams,
    body: { content: { 'application/json': { schema: applyInvoiceDiscountRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    400: errorResponse('Thiếu lý do, % vượt quá 100, hoặc thân request không khớp mode'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.update'),
    404: errorResponse('Không có phiếu thu cho lượt khám này'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION) hoặc phiếu không còn UNPAID (INVOICE_DISCOUNT_NOT_ALLOWED)'),
  },
});

// Hoá đơn "Gói tiêm" (#341 lát 3b) — không có lượt khám, định danh bằng id hoá đơn; cùng thân request/response với đường theo lượt khám.
const packInvoiceIdParams = z.object({ invoiceId: z.string().uuid() });
registry.registerPath({
  method: 'get',
  path: '/api/v1/billing/pack-invoices/{invoiceId}',
  tags: ['billing'],
  summary: 'Chi tiết hoá đơn "Gói tiêm" của chi nhánh đang làm (loại khác / chi nhánh khác → 404)',
  security: [{ bearerAuth: [] }],
  request: { params: packInvoiceIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.read'),
    404: errorResponse('Không có hoá đơn gói tiêm này ở chi nhánh đang làm'),
  },
});
const packInvoiceActions: { action: string; summary: string; permission: string; body?: z.ZodTypeAny; conflict: string }[] = [
  { action: 'pay', summary: 'Thu tiền hoá đơn gói tiêm — thu đủ thì gói chuyển "Đã thanh toán"', permission: 'invoice.update', body: markInvoicePaidRequestSchema, conflict: 'CONCURRENT_MODIFICATION, INVOICE_ALREADY_PAID, INVOICE_CLOSED hoặc gói đã đổi trạng thái (VACCINE_PACK_STATE)' },
  { action: 'pay-with-wallet', summary: 'Thu hoá đơn gói tiêm bằng Ví tạm ứng', permission: 'invoice.update', body: payInvoiceWithWalletRequestSchema, conflict: 'CONCURRENT_MODIFICATION, WALLET_INSUFFICIENT_BALANCE hoặc VACCINE_PACK_STATE' },
  { action: 'topup-and-pay-with-wallet', summary: 'Nạp ví rồi thu hoá đơn gói tiêm', permission: 'patient_wallet.topup', body: topUpAndPayInvoiceWithWalletRequestSchema, conflict: 'CONCURRENT_MODIFICATION hoặc VACCINE_PACK_STATE' },
  { action: 'revert-payment', summary: '"Đánh dấu chưa thu" hoá đơn gói tiêm — gói về "Chờ thanh toán"', permission: 'invoice.update', body: revertInvoicePaymentRequestSchema, conflict: 'CONCURRENT_MODIFICATION, INVOICE_NOT_PAID hoặc VACCINE_PACK_STATE' },
  { action: 'refund', summary: 'Hoàn tiền cả gói tiêm — gói chuyển "Đã hoàn tiền"', permission: 'invoice.refund', body: refundInvoiceRequestSchema, conflict: 'CONCURRENT_MODIFICATION, INVOICE_NOT_REFUNDABLE hoặc VACCINE_PACK_STATE' },
  { action: 'save-draft', summary: '"Lưu tạm" hoá đơn gói tiêm', permission: 'invoice.update', body: saveInvoiceDraftRequestSchema, conflict: 'CONCURRENT_MODIFICATION' },
  { action: 'print', summary: 'Ghi nhận in hoá đơn gói tiêm (idempotent)', permission: 'invoice.print', body: printInvoiceRequestSchema, conflict: '—' },
];
for (const a of packInvoiceActions) {
  registry.registerPath({
    method: 'post',
    path: `/api/v1/billing/pack-invoices/{invoiceId}/${a.action}`,
    tags: ['billing'],
    summary: a.summary,
    security: [{ bearerAuth: [] }],
    request: { params: packInvoiceIdParams, ...(a.body ? { body: { content: { 'application/json': { schema: a.body } } } } : {}) },
    responses: {
      200: jsonResponse('Thành công', envelope(invoiceResponseSchema)),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${a.permission}`),
      404: errorResponse('Không có hoá đơn gói tiêm này ở chi nhánh đang làm'),
      409: errorResponse(a.conflict),
    },
  });
}

const userIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'post',
  path: '/api/v1/users',
  tags: ['user-account'],
  summary: 'Tạo tài khoản nhân viên + gán vai trò (ADM-01)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createUserAccountRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(userAccountSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
    409: errorResponse('Trùng tên đăng nhập (USER_ACCOUNT_DUPLICATE_USERNAME)'),
    422: errorResponse('roleIds có giá trị không thuộc tenant này hoặc đã bị ẩn (ROLE_INVALID_REFERENCE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/me',
  tags: ['user-account'],
  summary: 'Hồ sơ của chính tài khoản đang đăng nhập — không cần quyền user_account.read',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(userAccountSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/me/login-history',
  tags: ['user-account'],
  summary: '10 lần đăng nhập gần nhất của chính mình (thời điểm, kết quả, địa chỉ máy, trình duyệt) — không cần quyền riêng',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(loginHistoryResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/{id}/login-history',
  tags: ['user-account'],
  summary: 'Lịch sử đăng nhập của một tài khoản (50 dòng/trang, lọc Thất bại) — quyền user_account.manage',
  security: [{ bearerAuth: [] }],
  request: { params: userIdParams, query: listLoginHistoryQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(loginHistoryResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/users/me',
  tags: ['user-account'],
  summary: 'Tự sửa 4 trường liên hệ (SĐT/Email/Ngày sinh/Giới tính) của chính mình',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updateOwnProfileRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(userAccountSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users',
  tags: ['user-account'],
  summary: 'Danh sách tài khoản, phân trang cursor',
  security: [{ bearerAuth: [] }],
  request: { query: listUserAccountsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listUserAccountsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/{id}',
  tags: ['user-account'],
  summary: 'Chi tiết một tài khoản',
  security: [{ bearerAuth: [] }],
  request: { params: userIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(userAccountSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/users/{id}',
  tags: ['user-account'],
  summary: 'Sửa hồ sơ/vai trò/trạng thái tài khoản — đổi vai trò hoặc vô hiệu hoá thu hồi toàn bộ phiên đang mở',
  security: [{ bearerAuth: [] }],
  request: {
    params: userIdParams,
    body: { content: { 'application/json': { schema: updateUserAccountRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(userAccountSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('roleIds có giá trị không thuộc tenant này hoặc đã bị ẩn (ROLE_INVALID_REFERENCE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/users/{id}/unlock',
  tags: ['user-account'],
  summary: 'Mở khoá tài khoản bị khoá do đăng nhập sai (khoá tạm hoặc vĩnh viễn) — chỉ tài khoản chung ít nhất một chi nhánh với người thao tác',
  security: [{ bearerAuth: [] }],
  request: {
    params: userIdParams,
    body: { content: { 'application/json': { schema: unlockUserAccountRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công (tài khoản không bị khoá thì trả nguyên trạng)', envelope(userAccountSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.unlock'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác hoặc không chung chi nhánh)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/users/{id}/reset-password',
  tags: ['user-account'],
  summary: 'Đặt lại mật khẩu — thu hồi toàn bộ phiên đang mở của tài khoản đó',
  security: [{ bearerAuth: [] }],
  request: {
    params: userIdParams,
    body: { content: { 'application/json': { schema: resetUserPasswordRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(userAccountSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/departments',
  tags: ['department'],
  summary: 'Tạo Khoa/Phòng (mở rộng ADM-01, phục vụ trường "Khoa/Phòng" trên form tài khoản)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createDepartmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(departmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/departments',
  tags: ['department'],
  summary: 'Danh sách Khoa/Phòng (không phân trang — quy mô nhỏ)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listDepartmentsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/departments/options',
  tags: ['department'],
  summary:
    'Chiếu tối thiểu {id,name}, chỉ Khoa đang active, gắn quyền reference_catalog.read (không cần user_account.read). queueOnly=true (#107) lọc thêm participatesInQueue cho điều phối "Hàng đợi khám"',
  security: [{ bearerAuth: [] }],
  request: { query: listDepartmentOptionsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listDepartmentOptionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền reference_catalog.read'),
  },
});

const departmentIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/departments/{id}',
  tags: ['department'],
  summary: 'Sửa tên/trạng thái Khoa/Phòng — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: departmentIdParams,
    body: { content: { 'application/json': { schema: updateDepartmentRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(departmentSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/department-types',
  tags: ['department'],
  summary: 'Tạo Loại Khoa/Phòng (mở rộng ADM-01)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createDepartmentTypeRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(departmentTypeSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/department-types',
  tags: ['department'],
  summary: 'Danh sách Loại Khoa/Phòng (không phân trang — quy mô nhỏ)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listDepartmentTypesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.read'),
  },
});

const departmentTypeIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/department-types/{id}',
  tags: ['department'],
  summary: 'Sửa tên/trạng thái Loại Khoa/Phòng — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: departmentTypeIdParams,
    body: { content: { 'application/json': { schema: updateDepartmentTypeRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(departmentTypeSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền user_account.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

const roleIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/roles',
  tags: ['role'],
  summary: 'Danh sách vai trò (ADM-07) — 5 vai trò mặc định + vai trò tuỳ biến của tenant',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listRolesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền role_permission.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/roles',
  tags: ['role'],
  summary: 'Tạo vai trò tuỳ biến (ADM-07) — bắt đầu với mọi quyền ở mức "Không"',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createRoleRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(listRolesResponseSchema.shape.items.element)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền role_permission.manage'),
    409: errorResponse('Trùng tên vai trò trong tenant (ROLE_DUPLICATE_NAME)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/roles/{id}',
  tags: ['role'],
  summary: 'Đổi tên vai trò tuỳ biến — vai trò mặc định hệ thống không đổi tên được',
  security: [{ bearerAuth: [] }],
  request: { params: roleIdParams, body: { content: { 'application/json': { schema: renameRoleRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(listRolesResponseSchema.shape.items.element)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền role_permission.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION) hoặc trùng tên (ROLE_DUPLICATE_NAME)'),
    422: errorResponse('Vai trò mặc định hệ thống, không đổi tên được (ROLE_IMMUTABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/roles/{id}/hide',
  tags: ['role'],
  summary: 'Ẩn vai trò tuỳ biến (soft-delete) — chặn nếu còn tài khoản đang gán, hoặc vai trò mặc định hệ thống',
  security: [{ bearerAuth: [] }],
  request: { params: roleIdParams, body: { content: { 'application/json': { schema: hideRoleRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã ẩn', envelope(z.object({ success: z.boolean() }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền role_permission.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION) hoặc còn tài khoản đang gán (ROLE_IN_USE)'),
    422: errorResponse('Vai trò mặc định hệ thống, không ẩn được (ROLE_IMMUTABLE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/roles/{id}/permissions',
  tags: ['role'],
  summary: 'Ma trận phân quyền đầy đủ của một vai trò — luôn đủ toàn bộ danh mục permission, "none" cho quyền chưa cấp',
  security: [{ bearerAuth: [] }],
  request: { params: roleIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(roleWithMatrixResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền role_permission.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/roles/{id}/permissions',
  tags: ['role'],
  summary: 'Ghi đè ma trận phân quyền của một vai trò — entries thiếu coi như giữ nguyên, dataScope="none" xoá quyền đã cấp',
  security: [{ bearerAuth: [] }],
  request: { params: roleIdParams, body: { content: { 'application/json': { schema: updateRolePermissionsRequestSchema } } } },
  responses: {
    200: jsonResponse('Cập nhật thành công', envelope(roleWithMatrixResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền role_permission.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('Vai trò vừa được người khác cập nhật (version lệch)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/rooms',
  tags: ['clinic'],
  summary: 'Tạo phòng khám (ADM-02)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createRoomRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(roomSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/rooms',
  tags: ['clinic'],
  summary: 'Danh sách phòng khám (không phân trang — quy mô nhỏ)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listRoomsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

const roomIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/rooms/{id}',
  tags: ['clinic'],
  summary: 'Sửa/khoá phòng khám — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: roomIdParams,
    body: { content: { 'application/json': { schema: updateRoomRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(roomSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shifts',
  tags: ['clinic'],
  summary: '"Ca làm việc" (docs/DECISIONS.md #101) — tạo mẫu ca mới, mã tự sinh',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createWorkShiftRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(workShiftItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    422: errorResponse('Giờ kết thúc không sau giờ bắt đầu, hoặc giờ nghỉ không hợp lệ (WORK_SHIFT_INVALID_TIME_RANGE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/work-shifts',
  tags: ['clinic'],
  summary: '"Ca làm việc" — danh sách mẫu ca của phòng khám (không phân trang — quy mô nhỏ)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listWorkShiftsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

const workShiftIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/work-shifts/{id}',
  tags: ['clinic'],
  summary: '"Ca làm việc" — sửa/ẩn mẫu ca, bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: workShiftIdParams,
    body: { content: { 'application/json': { schema: updateWorkShiftRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(workShiftItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Giờ kết thúc không sau giờ bắt đầu, hoặc giờ nghỉ không hợp lệ (WORK_SHIFT_INVALID_TIME_RANGE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/drugs',
  tags: ['drug'],
  summary: 'Danh mục thuốc (Sprint 4, S4-03) — tạo thuốc mới, THEO TENANT (phòng khám tự nhập)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createDrugRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(drugSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.create'),
    409: errorResponse('Trùng mã thuốc trong tenant (DRUG_DUPLICATE_CODE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/drugs',
  tags: ['drug'],
  summary: 'Tìm/liệt kê thuốc (dùng cả lúc kê đơn lẫn trang quản trị Danh mục thuốc)',
  security: [{ bearerAuth: [] }],
  request: { query: listDrugsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listDrugsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.read'),
  },
});

const drugIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/drugs/{id}',
  tags: ['drug'],
  summary: 'Lấy MỘT mặt hàng (thuốc/vật tư) theo id — nhẹ hơn tải cả danh sách (phát hiện bản ghi bị người khác sửa lúc form Sửa đang mở)',
  security: [{ bearerAuth: [] }],
  request: { params: drugIdParams },
  responses: {
    200: jsonResponse('Bản ghi hiện tại (kèm version mới nhất)', envelope(drugSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/drugs/{id}',
  tags: ['drug'],
  summary: 'Sửa/ẩn thuốc — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: drugIdParams,
    body: { content: { 'application/json': { schema: updateDrugRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(drugSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('Trùng mã thuốc, hoặc version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/prescription-templates',
  tags: ['drug'],
  summary: '"Đơn thuốc mẫu" (Kho Thuốc GĐ5) — liệt kê mẫu đang hoạt động, dùng chung toàn tenant',
  security: [{ bearerAuth: [] }],
  request: { query: listPrescriptionTemplatesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listPrescriptionTemplatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription_template.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prescription-templates',
  tags: ['drug'],
  summary: '"Đơn thuốc mẫu" (Kho Thuốc GĐ5) — tạo mẫu mới kèm dòng thuốc',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createPrescriptionTemplateRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(prescriptionTemplateSchema)),
    400: errorResponse('Có thuốc trong mẫu không tồn tại trong danh mục'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription_template.manage'),
  },
});

const prescriptionTemplateIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/prescription-templates/{id}',
  tags: ['drug'],
  summary: '"Đơn thuốc mẫu" (Kho Thuốc GĐ5) — sửa tên/dòng thuốc/ẩn mẫu, bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: prescriptionTemplateIdParams,
    body: { content: { 'application/json': { schema: updatePrescriptionTemplateRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(prescriptionTemplateSchema)),
    400: errorResponse('Có thuốc trong mẫu không tồn tại trong danh mục'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription_template.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

// ---------------------------------------------------------------------------------------------
// "Mẫu lời dặn" (Điều trị & Hẹn tái khám, docs/DECISIONS.md #222)
// ---------------------------------------------------------------------------------------------
registry.registerPath({
  method: 'get',
  path: '/api/v1/advice-templates',
  tags: ['advice-template'],
  summary: '"Mẫu lời dặn" — liệt kê mẫu đang dùng (includeInactive=true xem cả mẫu đã ẩn), dùng chung toàn phòng khám',
  security: [{ bearerAuth: [] }],
  request: { query: listAdviceTemplatesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listAdviceTemplatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền advice_template.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/advice-templates',
  tags: ['advice-template'],
  summary: '"Mẫu lời dặn" — tạo mẫu mới',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createAdviceTemplateRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(adviceTemplateSchema)),
    400: errorResponse('Tên/nội dung trống hoặc quá dài'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền advice_template.manage'),
    409: errorResponse('Trùng tên mẫu (ADVICE_TEMPLATE_DUPLICATE_NAME)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/advice-templates/{id}',
  tags: ['advice-template'],
  summary: '"Mẫu lời dặn" — sửa tên/nội dung/ẩn mẫu, bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: updateAdviceTemplateRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(adviceTemplateSchema)),
    400: errorResponse('Tên/nội dung trống hoặc quá dài'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền advice_template.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('Trùng tên mẫu, hoặc version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

// ---------------------------------------------------------------------------------------------
// Thuốc bệnh nhân đang dùng (docs/DECISIONS.md #338) — dữ liệu theo BỆNH NHÂN, chung cả công ty
// ---------------------------------------------------------------------------------------------
registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/current-medications',
  tags: ['current-medication'],
  summary: '"Thuốc đang dùng" — thuốc trong đơn đã ký còn số ngày dùng + thuốc ngoài phòng khám nhập tay',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(currentMedicationsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_external_medication.read'),
    404: errorResponse('Không tìm thấy bệnh nhân (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/external-medications/options',
  tags: ['current-medication'],
  summary: 'Gợi ý "Thuốc hoặc hoạt chất" khi thêm thuốc ngoài phòng khám (tìm không dấu, khớp cả tên khác)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), query: z.object({ q: z.string().optional() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(externalMedicationOptionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_external_medication.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/external-medications',
  tags: ['current-medication'],
  summary: 'Thêm thuốc bệnh nhân đang dùng ngoài phòng khám (chọn thuốc HOẶC hoạt chất)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: createExternalMedicationRequestSchema } } } },
  responses: {
    201: jsonResponse('Đã thêm', envelope(externalMedicationSchema)),
    400: errorResponse('Chọn cả hai/không chọn gì, thuốc/hoạt chất không có trong danh mục, hoặc ngày kết thúc đã qua'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_external_medication.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('Hồ sơ bệnh nhân đã được gộp (PATIENT_ALREADY_MERGED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/external-medications/{id}/stop',
  tags: ['current-medication'],
  summary: '"Ngừng dùng" một thuốc ngoài phòng khám (giữ lại làm lịch sử, không xoá)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }), body: { content: { 'application/json': { schema: stopExternalMedicationRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã ngừng', envelope(z.object({ id: z.string().uuid() }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_external_medication.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân hoặc dòng thuốc'),
    409: errorResponse('Đã ngừng trước đó hoặc version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

// ---------------------------------------------------------------------------------------------
// Danh mục vắc-xin + lịch mũi (docs/DECISIONS.md #341, gói "Tiêm chủng") — dữ liệu chung cả công ty
// ---------------------------------------------------------------------------------------------
const vaccinePackOffError = errorResponse('Công ty chưa bật gói "Tiêm chủng & vắc-xin" (MODULE_NOT_ENABLED)');

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccines',
  tags: ['vaccine'],
  summary: '"Vắc-xin" — liệt kê vắc-xin phòng bệnh kèm lịch mũi (cần gói Tiêm chủng)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listVaccinesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.read'),
    409: vaccinePackOffError,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccines',
  tags: ['vaccine'],
  summary: '"Vắc-xin" — thêm vắc-xin của phòng khám (nguồn CUSTOM, chưa có lịch)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createVaccineRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(vaccineItemSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.manage'),
    409: errorResponse('Tên trùng (VACCINE_DUPLICATE_NAME) hoặc chưa bật gói Tiêm chủng (MODULE_NOT_ENABLED)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/vaccines/{id}',
  tags: ['vaccine'],
  summary: '"Vắc-xin" — sửa tên/phòng bệnh, tạm tắt hoặc bật lại; bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: updateVaccineRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(vaccineItemSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION), tên trùng (VACCINE_DUPLICATE_NAME) hoặc chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/vaccines/{id}/doses',
  tags: ['vaccine'],
  summary: '"Vắc-xin" — thay TOÀN BỘ lịch mũi (mảng rỗng = xoá hết lịch); bắt buộc kèm version của vắc-xin',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: replaceVaccineDosesRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Đã thay lịch', envelope(vaccineItemSchema)),
    400: errorResponse('Lịch không hợp lệ (số mũi không liên tục, tuổi khuyến nghị nhỏ hơn tuổi tối thiểu...)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION) hoặc chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccines/{id}/products',
  tags: ['vaccine'],
  summary: '"Vắc-xin" — nối một mặt hàng kho loại Vắc-xin vào vắc-xin (mỗi mặt hàng chỉ thuộc một vắc-xin)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: linkVaccineProductRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Đã nối', envelope(vaccineItemSchema)),
    400: errorResponse('Mặt hàng không có trong kho hoặc không thuộc loại Vắc-xin'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.manage'),
    404: errorResponse('Không tìm thấy vắc-xin (không tồn tại hoặc thuộc công ty khác)'),
    409: errorResponse('Mặt hàng đã thuộc một vắc-xin (VACCINE_PRODUCT_ALREADY_LINKED) hoặc chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/vaccines/{id}/products/{drugId}',
  tags: ['vaccine'],
  summary: '"Vắc-xin" — gỡ mặt hàng kho khỏi vắc-xin (mặt hàng và tồn kho không đổi)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid(), drugId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Đã gỡ', envelope(vaccineItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.manage'),
    404: errorResponse('Không tìm thấy vắc-xin, hoặc mặt hàng không thuộc vắc-xin này'),
    409: errorResponse('Chưa bật gói Tiêm chủng (MODULE_NOT_ENABLED)'),
  },
});

// Gói thai sản (docs/DECISIONS.md #369): gói mẫu chung công ty; gói đã bán và tiền theo chi nhánh bán, lượt dùng ở mọi chi nhánh.
type RouteRow = { method: 'get' | 'post' | 'put' | 'delete'; path: string; summary: string; permission: string; query?: z.ZodObject; body?: z.ZodTypeAny; response?: z.ZodTypeAny; conflict?: string };
const MATERNITY_SELL = 'maternity_pack.sell';
const MATERNITY_READ = 'maternity_pack.read';
const maternityRoutes: RouteRow[] = [
  { method: 'get', path: 'maternity-pack-templates', summary: 'Gói mẫu kèm giá hôm nay, và dịch vụ chọn được', permission: MATERNITY_READ, response: listMaternityPackTemplatesResponseSchema },
  { method: 'post', path: 'maternity-pack-templates', summary: 'Thêm gói mẫu', permission: 'reference_catalog.manage', body: createMaternityPackTemplateRequestSchema, response: maternityPackTemplateSchema, conflict: 'Tên trùng' },
  { method: 'put', path: 'maternity-pack-templates/{id}', summary: 'Sửa gói mẫu, thay cả danh sách dịch vụ', permission: 'reference_catalog.manage', body: updateMaternityPackTemplateRequestSchema, response: maternityPackTemplateSchema, conflict: 'Version không khớp hoặc tên trùng' },
  { method: 'delete', path: 'maternity-pack-templates/{id}', summary: 'Xoá gói mẫu, gói đã bán giữ nguyên', permission: 'reference_catalog.manage', query: deleteMaternityPackTemplateRequestSchema, response: z.object({ ok: z.boolean() }), conflict: 'Version không khớp' },
  { method: 'get', path: 'maternity-packs', summary: 'Danh sách gói của chi nhánh bán theo thẻ', permission: MATERNITY_READ, query: listMaternityPacksQuerySchema, response: listMaternityPacksResponseSchema },
  { method: 'get', path: 'maternity-packs/export', summary: 'Xuất Excel danh sách gói', permission: MATERNITY_READ, query: listMaternityPacksQuerySchema },
  { method: 'get', path: 'maternity-packs/context/{patientId}', summary: 'Hồ sơ thai kỳ và gói hiện có của người mua', permission: MATERNITY_SELL, response: maternityPackContextSchema },
  { method: 'post', path: 'maternity-packs/context/{patientId}/episode', summary: 'Mở hồ sơ thai kỳ theo ngày đầu kỳ kinh cuối', permission: MATERNITY_SELL, body: openMaternityEpisodeRequestSchema, response: maternityPackContextSchema, conflict: 'Đã có hồ sơ thai kỳ đang mở' },
  { method: 'get', path: 'maternity-packs/patient/{patientId}', summary: 'Gói đang dùng của người bệnh và dịch vụ của lượt khám đã tính vào gói', permission: MATERNITY_READ, query: patientMaternityPackQuerySchema, response: patientMaternityPackSchema },
  { method: 'post', path: 'maternity-packs/usages/{usageId}/charge', summary: 'Chuyển dịch vụ trong gói sang thu lẻ, bắt buộc lý do', permission: MATERNITY_SELL, body: releaseMaternityUsageRequestSchema, response: patientMaternityPackSchema, conflict: 'Lượt đã trả hoặc gói đã đổi trạng thái (MATERNITY_PACK_STATE)' },
  { method: 'post', path: 'maternity-packs/usages/{usageId}/release', summary: 'Trả lượt khi người bệnh không làm dịch vụ', permission: MATERNITY_SELL, body: releaseMaternityUsageRequestSchema, response: patientMaternityPackSchema, conflict: 'Dịch vụ đã làm hoặc lượt đã trả' },
  { method: 'post', path: 'maternity-packs', summary: 'Lưu nháp hoặc chốt gói và chuyển Thu ngân', permission: MATERNITY_SELL, body: createMaternityPackRequestSchema, response: maternityPackDetailSchema, conflict: 'Thai kỳ đã có gói' },
  { method: 'get', path: 'maternity-packs/{id}', summary: 'Chi tiết gói; chi nhánh khác không thấy tiền', permission: MATERNITY_READ, response: maternityPackDetailSchema },
  { method: 'put', path: 'maternity-packs/{id}', summary: 'Sửa gói chưa thu tiền', permission: MATERNITY_SELL, body: updateMaternityPackRequestSchema, response: maternityPackDetailSchema, conflict: 'Version không khớp hoặc gói đã đổi trạng thái' },
  { method: 'post', path: 'maternity-packs/{id}/cancel', summary: 'Huỷ gói chưa thu tiền', permission: MATERNITY_SELL, body: cancelMaternityPackRequestSchema, response: maternityPackDetailSchema, conflict: 'Version không khớp hoặc gói đã đổi trạng thái' },
  { method: 'post', path: 'maternity-packs/{id}/change-preview', summary: 'Xem trước tiền thu thêm khi đổi dịch vụ hoặc đổi gói', permission: MATERNITY_SELL, body: maternityPackChangePreviewRequestSchema, response: maternityPackChangePreviewSchema },
  { method: 'post', path: 'maternity-packs/{id}/changes', summary: 'Đổi dịch vụ của lượt chưa dùng hoặc đổi gói', permission: MATERNITY_SELL, body: maternityPackChangeRequestSchema, response: maternityPackChangeResponseSchema, conflict: 'Version không khớp hoặc gói đang có lần đổi chờ thu' },
  { method: 'post', path: 'maternity-packs/{id}/changes/cancel', summary: 'Huỷ lần đổi đang chờ thu thêm', permission: MATERNITY_SELL, body: cancelMaternityPackChangeRequestSchema, response: maternityPackDetailSchema, conflict: 'Version không khớp' },
  { method: 'get', path: 'maternity-packs/{id}/refund-preview', summary: 'Số tiền hoàn: đã trả trừ phần đã dùng theo giá trong gói', permission: 'invoice.refund', response: maternityPackRefundPreviewSchema },
  { method: 'post', path: 'maternity-packs/{id}/refund', summary: 'Huỷ gói và hoàn tiền', permission: 'invoice.refund', body: refundMaternityPackRequestSchema, response: maternityPackDetailSchema, conflict: 'Version không khớp hoặc gói đã đổi trạng thái' },
];
/** Khai một bảng route cùng khuôn; mỗi dòng một đường dẫn. */
function registerRoutes(tag: string, label: string, routes: readonly RouteRow[]): void {
  for (const r of routes) {
    const params = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
    registry.registerPath({
      method: r.method,
      path: `/api/v1/${r.path}`,
      tags: [tag],
      summary: `${label}: ${r.summary}`,
      security: [{ bearerAuth: [] }],
      request: {
        ...(params.length > 0 ? { params: z.object(Object.fromEntries(params.map((p) => [p, z.string().uuid()]))) } : {}),
        ...(r.query ? { query: r.query } : {}),
        ...(r.body ? { body: { content: { 'application/json': { schema: r.body } } } } : {}),
      },
      responses: {
        200: r.response ? jsonResponse('Thành công', envelope(r.response)) : { description: 'Tệp Excel', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: z.string() } } },
        ...(r.body || r.query ? { 400: errorResponse('Dữ liệu không hợp lệ') } : {}),
        401: errorResponse('Thiếu hoặc sai access token'),
        403: errorResponse(`Không có quyền ${r.permission}`),
        ...(params.length > 0 ? { 404: errorResponse('Không tìm thấy, hoặc thuộc công ty khác') } : {}),
        ...(r.conflict ? { 409: errorResponse(r.conflict) } : {}),
      },
    });
  }
}
registerRoutes('maternity-pack', '"Gói thai sản"', maternityRoutes);

// Khám sau sinh (#370).
const POSTPARTUM_CONFLICT = 'Lượt khám không thuộc khám sau sinh (POSTPARTUM_NOT_APPLICABLE), chưa bắt đầu khám, đã ký, hoặc đã được người khác cập nhật';
registerRoutes('encounter', 'Khám sau sinh', [
  { method: 'get', path: 'encounters/{id}/postpartum-exam', summary: 'phiếu của lượt khám; phần sàng lọc trầm cảm chỉ trả cho người được xem thông tin hạn chế', permission: 'antenatal_exam.read', response: postpartumExamResponseSchema },
  { method: 'put', path: 'encounters/{id}/postpartum-exam', summary: 'ghi phiếu lúc đang khám', permission: 'antenatal_exam.update', body: savePostpartumExamRequestSchema, response: postpartumExamResponseSchema, conflict: POSTPARTUM_CONFLICT },
  { method: 'post', path: 'encounters/{id}/postpartum-exam/amend', summary: 'đính chính sau khi hoàn tất khám', permission: 'antenatal_exam.update', body: amendPostpartumExamRequestSchema, response: postpartumExamResponseSchema, conflict: `${POSTPARTUM_CONFLICT}; còn dấu hiệu nguy hiểm chưa ghi hướng xử trí (POSTPARTUM_ACTION_REQUIRED)` },
  { method: 'put', path: 'encounters/{id}/postpartum-screening', summary: 'ghi hai câu sàng lọc trầm cảm và thang EPDS', permission: 'postpartum_screening.record', body: savePostpartumScreeningRequestSchema, response: postpartumExamResponseSchema, conflict: POSTPARTUM_CONFLICT },
  { method: 'get', path: 'patients/{patientId}/care-episodes/{id}/postpartum-visits', summary: 'các lần khám của một lần sinh', permission: 'antenatal_exam.read', response: listPostpartumVisitsResponseSchema },
  { method: 'post', path: 'patients/{patientId}/care-episodes/birth', summary: 'tạo hồ sơ đã sinh cho người sinh nơi khác rồi gắn lượt đang khám', permission: 'care_episode.manage', body: createBirthEpisodeRequestSchema, response: careEpisodeListResponseSchema, conflict: 'Đang có thai kỳ mở, đã có hồ sơ của lần sinh này, hoặc đã sinh quá 12 tuần' },
  { method: 'get', path: 'postpartum-follow-ups', summary: 'danh sách cần khám lại; người không xem được phiếu chỉ thấy ngày cần hẹn', permission: 'pregnancy_follow_up.read', query: listPostpartumFollowUpsQuerySchema, response: listPostpartumFollowUpsResponseSchema },
  { method: 'get', path: 'postpartum-follow-ups/{id}/contacts', summary: 'nhật ký cuộc gọi', permission: 'pregnancy_follow_up.read', response: listPostpartumContactsResponseSchema },
  { method: 'post', path: 'postpartum-follow-ups/{id}/contacts', summary: 'ghi cuộc gọi', permission: 'pregnancy_follow_up.contact', body: createPostpartumContactRequestSchema, response: listPostpartumContactsResponseSchema },
]);

// Báo cáo Sản phụ khoa (#370): mỗi báo cáo một đường xem và một đường xuất Excel.
registerRoutes(
  'report',
  'Báo cáo Sản phụ khoa (scope=all|pick cần thêm company_report.read)',
  (
    [
      ['pregnancies', 'thai phụ theo tháng dự sinh', obgynSnapshotQuerySchema, obgynPregnancyReportSchema],
      ['pregnancies/list', 'danh sách thai phụ của một con số', obgynPregnancyListQuerySchema, obgynPregnancyListSchema],
      ['quality', 'chất lượng theo dõi thai', obgynPeriodQuerySchema, obgynQualityReportSchema],
      ['gynecology', 'tầm soát, thủ thuật, tránh thai', obgynPeriodQuerySchema, obgynGynecologyReportSchema],
      ['gynecology/overdue', 'danh sách quá hạn tầm soát lại', obgynSnapshotQuerySchema, obgynScreeningOverdueListSchema],
      ['packs', 'gói thai sản', obgynPeriodQuerySchema, obgynPackReportSchema],
    ] as const
  ).flatMap(([path, summary, query, response]): RouteRow[] => {
    const permission = path === 'packs' ? 'obgyn_report.read và revenue_report.read' : 'obgyn_report.read';
    return [
      { method: 'get', path: `reports/obgyn/${path}`, summary, permission, query, response },
      { method: 'get', path: `reports/obgyn/${path}/export`, summary: `xuất Excel ${summary}`, permission, query },
    ];
  }),
);

// Gói tiêm MẪU (docs/DECISIONS.md #341 lát 3a) — dữ liệu chung cả công ty, quyền dùng lại vaccine_catalog.*
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-pack-templates',
  tags: ['vaccine'],
  summary: '"Gói tiêm mẫu" — liệt kê gói mẫu kèm giá hôm nay + danh mục vắc-xin (lịch mũi, sản phẩm, giá) để soạn gói',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listVaccinePackTemplatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.read'),
    409: vaccinePackOffError,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-pack-templates',
  tags: ['vaccine'],
  summary: '"Gói tiêm mẫu" — thêm gói mẫu cùng các mũi',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createVaccinePackTemplateRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(vaccinePackTemplateSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (mũi không có trong lịch, sản phẩm không thuộc vắc-xin...)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.manage'),
    409: errorResponse('Tên trùng (VACCINE_PACK_TEMPLATE_DUPLICATE_NAME) hoặc chưa bật gói Tiêm chủng (MODULE_NOT_ENABLED)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/vaccine-pack-templates/{id}',
  tags: ['vaccine'],
  summary: '"Gói tiêm mẫu" — lưu cả gói (thông tin + toàn bộ các mũi); bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: updateVaccinePackTemplateRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Đã lưu', envelope(vaccinePackTemplateSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (mũi không có trong lịch, sản phẩm không thuộc vắc-xin...)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_catalog.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION), tên trùng (VACCINE_PACK_TEMPLATE_DUPLICATE_NAME) hoặc chưa bật gói Tiêm chủng'),
  },
});

// "Bán gói tiêm" (#341 lát 3b mục 5a) — quyền vaccine_pack.sell, gói theo chi nhánh đang làm việc.
const sellForbidden = errorResponse('Không có quyền vaccine_pack.sell');
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-packs/catalog',
  tags: ['vaccine'],
  summary: '"Bán gói tiêm" — gói mẫu (kèm cờ đang dùng) + vắc-xin, lịch mũi, sản phẩm kèm giá hôm nay',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(listVaccinePackTemplatesResponseSchema)), 401: errorResponse('Thiếu hoặc sai access token'), 403: sellForbidden, 409: vaccinePackOffError },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-packs/other-doses',
  tags: ['vaccine'],
  summary: '"Bán gói tiêm" — vắc-xin trong các gói khác còn hiệu lực của người mua (cảnh báo trùng)',
  security: [{ bearerAuth: [] }],
  request: { query: vaccinePackOtherDosesQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(vaccinePackOtherDosesResponseSchema)), 401: errorResponse('Thiếu hoặc sai access token'), 403: sellForbidden, 409: vaccinePackOffError },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-packs',
  tags: ['vaccine'],
  summary: '"Bán gói tiêm" — tab "Gói chờ thanh toán" (nháp + chờ thu) hoặc "Gói đã bán hôm nay" của chi nhánh, kèm số dòng mỗi tab',
  security: [{ bearerAuth: [] }],
  request: { query: listVaccinePacksQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(listVaccinePacksResponseSchema)), 401: errorResponse('Thiếu hoặc sai access token'), 403: sellForbidden, 409: vaccinePackOffError },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-packs/{id}',
  tags: ['vaccine'],
  summary: '"Bán gói tiêm" — chi tiết một gói của chi nhánh đang làm việc',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinePackDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: vaccinePackOffError,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-packs',
  tags: ['vaccine'],
  summary: '"Bán gói tiêm" — lưu nháp (confirm=false) hoặc chốt gói & chuyển Thu ngân (confirm=true: tạo hồ sơ khách mới + hoá đơn chờ thu)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createVaccinePackRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã lưu', envelope(vaccinePackDetailSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (mũi/sản phẩm sai, hạ thêm quá mức, chưa chọn sản phẩm khi chốt...)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    409: vaccinePackOffError,
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/vaccine-packs/{id}',
  tags: ['vaccine'],
  summary: '"Bán gói tiêm" — sửa nháp (lưu lại hoặc chốt) hoặc gói chờ thu (hoá đơn chờ thu cập nhật theo); bắt buộc version',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: updateVaccinePackRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã lưu', envelope(vaccinePackDetailSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION), gói đã thu/huỷ (VACCINE_PACK_STATE) hoặc chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-packs/{id}/cancel',
  tags: ['vaccine'],
  summary: '"Bán gói tiêm" — huỷ nháp / gói chờ thu (bắt buộc lý do); gói chờ thu thì huỷ luôn hoá đơn chờ thu',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: cancelVaccinePackRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã huỷ', envelope(vaccinePackDetailSchema)),
    400: errorResponse('Thiếu lý do'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION) hoặc gói đã thu/huỷ (VACCINE_PACK_STATE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-packs/patient/{patientId}',
  tags: ['vaccine'],
  summary: '"Gói tiêm đã mua" ở hồ sơ bệnh nhân — gói mọi chi nhánh (chờ thu / đã thu / đã hoàn); tiền chi nhánh không được gán thì che (amountHidden)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(listPatientVaccinePacksResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccine_pack.read'),
    409: vaccinePackOffError,
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-packs/{id}/items/{itemId}/reschedule-preview',
  tags: ['vaccine'],
  summary: '"Đổi ngày" một mũi — xem trước: lý do chặn hoặc các mũi sẽ đổi (mũi đang đổi + mũi sau bị lùi)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid(), itemId: z.string().uuid() }), query: rescheduleVaccinePackDosePreviewQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(rescheduleVaccinePackDosePreviewSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Gói chưa thu tiền / đã hoàn (VACCINE_PACK_STATE) hoặc chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-packs/{id}/items/{itemId}/reschedule',
  tags: ['vaccine'],
  summary: '"Đổi ngày" một mũi của gói đã thu — bắt buộc lý do; mũi sau vi phạm khoảng cách tự lùi; ghi nhật ký',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid(), itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: rescheduleVaccinePackDoseRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã đổi ngày', envelope(patientVaccinePackSchema)),
    400: errorResponse('Thiếu lý do, ngày sớm hơn luật lịch tiêm hoặc sau hạn dùng gói'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION) hoặc gói chưa thu tiền / đã hoàn (VACCINE_PACK_STATE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-pack-appointments',
  tags: ['vaccine'],
  summary: 'Mũi tiêm của các lịch Tiêm chủng cả ngày ở chi nhánh trong một ngày (màn Lịch hẹn) — quyền appointment.read',
  security: [{ bearerAuth: [] }],
  request: { query: vaccineAppointmentDosesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccineAppointmentDosesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền appointment.read'),
    409: vaccinePackOffError,
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-pack-appointments/{appointmentId}/reschedule-preview',
  tags: ['vaccine'],
  summary: '"Dời lịch tiêm" — xem trước: lý do chặn hoặc các mũi sẽ đổi ngày (mọi mũi trên lịch + mũi sau bị lùi)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ appointmentId: z.string().uuid() }), query: rescheduleVaccinePackDosePreviewQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(rescheduleVaccinePackDosePreviewSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, không phải lịch theo gói, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Lịch không còn Đã đặt hoặc gói đã hoàn (VACCINE_PACK_STATE) hoặc chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-pack-appointments/{appointmentId}/reschedule',
  tags: ['vaccine'],
  summary: '"Dời lịch tiêm" — đổi ngày dự kiến mọi mũi trên lịch (cùng luật Đổi ngày), lịch cũ thành Đã dời; bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ appointmentId: z.string().uuid() }), body: { content: { 'application/json': { schema: rescheduleVaccineAppointmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã dời lịch', envelope(rescheduleVaccineAppointmentResponseSchema)),
    400: errorResponse('Thiếu lý do, ngày sớm hơn luật lịch tiêm, sau hạn dùng gói hoặc trùng ngày đang hẹn'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Version lịch không khớp (CONCURRENT_MODIFICATION) hoặc lịch không còn Đã đặt (VACCINE_PACK_STATE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-packs/{id}/items/{itemId}/change-preview',
  tags: ['vaccine'],
  summary: '"Đổi sản phẩm" một mũi — xem trước: lý do chặn, sản phẩm chọn được (giá hôm nay), mũi sau đổi kèm được, các dòng chênh khi đã chọn sản phẩm',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid(), itemId: z.string().uuid() }), query: vaccinePackChangePreviewQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinePackChangePreviewSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: vaccinePackOffError,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-packs/{id}/items/{itemId}/change',
  tags: ['vaccine'],
  summary: '"Đổi sản phẩm" một mũi (kèm các mũi sau cùng vắc-xin) — chênh dương tạo phiếu "Gói tiêm – thu thêm", áp khi thu xong; chênh ≤ 0 đổi ngay; ghi nhật ký',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid(), itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: changeVaccinePackProductRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã đổi / đã chuyển Thu ngân', envelope(changeVaccinePackProductResponseSchema)),
    400: errorResponse('Thiếu lý do, mũi đang chờ thu thêm, gói hết hạn, sản phẩm không thuộc vắc-xin hoặc chưa có giá'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION) hoặc gói chưa thu tiền / đã hoàn (VACCINE_PACK_STATE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-packs/{id}/items/{itemId}/cancel-change',
  tags: ['vaccine'],
  summary: '"Huỷ đổi" lần đổi sản phẩm đang chờ thu thêm của mũi — huỷ cả các mũi cùng phiếu thu thêm và phiếu đó; bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid(), itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: cancelVaccinePackChangeRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã huỷ đổi', envelope(patientVaccinePackSchema)),
    400: errorResponse('Thiếu lý do hoặc mũi không có lần đổi chờ thu thêm'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: sellForbidden,
    404: errorResponse('Không tìm thấy (không tồn tại, chi nhánh khác hoặc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION) hoặc phiếu thu thêm đã thu (VACCINE_PACK_STATE)'),
  },
});

// ---------------------------------------------------------------------------------------------
// Thuốc cho thai phụ và người cho con bú (docs/DECISIONS.md #364) — dữ liệu chung cả công ty
// ---------------------------------------------------------------------------------------------
registry.registerPath({
  method: 'get',
  path: '/api/v1/pregnancy-drug-rules',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Danh mục Thuốc cho thai phụ và người cho con bú',
  responses: {
    200: jsonResponse('Thành công', envelope(listPregnancyDrugRulesResponseSchema)),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/pregnancy-drug-rules/reviewers',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Bác sĩ chọn được làm người duyệt chuyên môn',
  responses: {
    200: jsonResponse('Thành công', envelope(ruleReviewersResponseSchema)),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/pregnancy-drug-rules/approve',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Duyệt và kích hoạt quy tắc mặc định',
  request: { body: { content: { 'application/json': { schema: approveDefaultRulesRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(approveDefaultRulesResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    422: errorResponse('Người duyệt không hợp lệ hoặc bộ quy tắc vừa thay đổi'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/pregnancy-drug-rules',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Thêm quy tắc của phòng khám',
  request: { body: { content: { 'application/json': { schema: createPregnancyDrugRuleRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(pregnancyDrugRuleItemSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    422: errorResponse('Trùng quy tắc hoặc nhóm không còn trong danh mục'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/pregnancy-drug-rules/{id}',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Sửa quy tắc của phòng khám',
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: updatePregnancyDrugRuleRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(pregnancyDrugRuleItemSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Người khác vừa sửa'),
    422: errorResponse('Vi phạm quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/pregnancy-drug-rules/{id}',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Xoá quy tắc của phòng khám',
  request: { params: z.object({ id: z.string().uuid() }), query: ruleVersionQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ ok: z.boolean() }))),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Người khác vừa sửa'),
    422: errorResponse('Vi phạm quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/pregnancy-drug-rules/import-template',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Tải tệp Excel mẫu',
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/pregnancy-drug-rules/export',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Xuất Excel danh mục Thuốc cho thai phụ',
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/pregnancy-drug-rules/import/inspect',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Nhập Excel, bước đọc tệp: các sheet và cột',
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }), sheet: z.string().optional() }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(importInspectResponseSchema)),
    400: errorResponse('Thiếu tệp hoặc tệp không đúng mẫu'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/pregnancy-drug-rules/import/preview',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Nhập Excel, bước xem trước: dòng hợp lệ, trùng, lỗi',
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }), sheet: z.string().optional() }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(pregnancyDrugImportPreviewResponseSchema)),
    400: errorResponse('Thiếu tệp hoặc tệp không đúng mẫu'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/pregnancy-drug-rules/import/commit',
  tags: ['pregnancy-drug'],
  security: [{ bearerAuth: [] }],
  summary: 'Nhập Excel, bước ghi các dòng hợp lệ',
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }), sheet: z.string().optional() }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(catalogImportCommitResponseSchema)),
    400: errorResponse('Thiếu tệp hoặc tệp không đúng mẫu'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

// Liều trẻ em theo hoạt chất (#366).
registry.registerPath({
  method: 'get',
  path: '/api/v1/ingredient-dose-rules',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Danh mục Liều trẻ em',
  responses: {
    200: jsonResponse('Thành công', envelope(listIngredientDoseRulesResponseSchema)),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/ingredient-dose-rules/reviewers',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Bác sĩ chọn được làm người duyệt chuyên môn',
  responses: {
    200: jsonResponse('Thành công', envelope(ruleReviewersResponseSchema)),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/ingredient-dose-rules/approve',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Duyệt và kích hoạt quy tắc mặc định',
  request: { body: { content: { 'application/json': { schema: approveDefaultRulesRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(approveDefaultRulesResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    422: errorResponse('Người duyệt không hợp lệ hoặc bộ quy tắc vừa thay đổi'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/ingredient-dose-rules',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Thêm quy tắc của phòng khám',
  request: { body: { content: { 'application/json': { schema: createIngredientDoseRuleRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(ingredientDoseRuleItemSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    422: errorResponse('Trùng quy tắc hoặc nhóm không còn trong danh mục'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/ingredient-dose-rules/{id}',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Sửa quy tắc của phòng khám',
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: updateIngredientDoseRuleRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(ingredientDoseRuleItemSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Người khác vừa sửa'),
    422: errorResponse('Vi phạm quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/ingredient-dose-rules/{id}',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Xoá quy tắc của phòng khám',
  request: { params: z.object({ id: z.string().uuid() }), query: ruleVersionQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ ok: z.boolean() }))),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Người khác vừa sửa'),
    422: errorResponse('Vi phạm quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/ingredient-dose-rules/import-template',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Tải tệp Excel mẫu',
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/ingredient-dose-rules/export',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Xuất Excel danh mục Liều trẻ em',
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/ingredient-dose-rules/import/inspect',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Nhập Excel, bước đọc tệp: các sheet và cột',
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }), sheet: z.string().optional() }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(importInspectResponseSchema)),
    400: errorResponse('Thiếu tệp hoặc tệp không đúng mẫu'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/ingredient-dose-rules/import/preview',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Nhập Excel, bước xem trước: dòng hợp lệ, trùng, lỗi',
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }), sheet: z.string().optional() }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(ingredientDoseImportPreviewResponseSchema)),
    400: errorResponse('Thiếu tệp hoặc tệp không đúng mẫu'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/ingredient-dose-rules/import/commit',
  tags: ['ingredient-dose'],
  security: [{ bearerAuth: [] }],
  summary: 'Nhập Excel, bước ghi các dòng hợp lệ',
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }), sheet: z.string().optional() }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(catalogImportCommitResponseSchema)),
    400: errorResponse('Thiếu tệp hoặc tệp không đúng mẫu'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/pregnancy-status',
  tags: ['encounter'],
  security: [{ bearerAuth: [] }],
  summary: 'Ghi người bệnh đang mang thai, cho con bú hay không ở lượt khám',
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: savePregnancyStatusRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionResponseSchema)),
    400: errorResponse('Dữ liệu gửi lên không hợp lệ'),
    401: errorResponse('Chưa đăng nhập'),
    403: errorResponse('Không có quyền prescription.create'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Người khác vừa sửa'),
    422: errorResponse('Vi phạm quy tắc nghiệp vụ'),
  },
});

// ---------------------------------------------------------------------------------------------
// Tương tác thuốc hai tầng (docs/DECISIONS.md #338) — dữ liệu chung cả công ty
// ---------------------------------------------------------------------------------------------
registry.registerPath({
  method: 'get',
  path: '/api/v1/drug-interactions',
  tags: ['drug-interaction'],
  summary: '"Tương tác thuốc" — liệt kê mọi cặp (Bộ Y tế + phòng khám tự thêm, kể cả cặp đã tạm tắt)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listDrugInteractionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug_interaction.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/drug-interactions',
  tags: ['drug-interaction'],
  summary: '"Tương tác thuốc" — thêm cặp của phòng khám (tầng CLINIC)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createDrugInteractionRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(drugInteractionItemSchema)),
    400: errorResponse('Thiếu hoạt chất/nhóm ở một bên, hoặc dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    422: errorResponse('Mã nhóm dị ứng chéo không có trong danh mục (DRUG_INTERACTION_UNKNOWN_GROUP)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/drug-interactions/{id}',
  tags: ['drug-interaction'],
  summary: '"Tương tác thuốc" — sửa cặp của phòng khám, bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: updateDrugInteractionRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(drugInteractionItemSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc công ty khác)'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Cặp Bộ Y tế không sửa được (DRUG_INTERACTION_BYT_READ_ONLY) hoặc nhóm dị ứng chéo không có trong danh mục'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/drug-interactions/{id}',
  tags: ['drug-interaction'],
  summary: '"Tương tác thuốc" — xoá MỀM cặp của phòng khám (cặp Bộ Y tế chỉ tạm tắt được)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), query: drugInteractionVersionQuerySchema },
  responses: {
    200: jsonResponse('Đã xoá', envelope(z.object({ ok: z.literal(true) }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Cặp Bộ Y tế không xoá được (DRUG_INTERACTION_BYT_READ_ONLY)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/drug-interactions/{id}/disable',
  tags: ['drug-interaction'],
  summary: '"Tương tác thuốc" — tạm tắt cặp Bộ Y tế, lý do bắt buộc (ghi nhật ký)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: disableDrugInteractionRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Đã tạm tắt', envelope(drugInteractionItemSchema)),
    400: errorResponse('Thiếu lý do'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Chỉ cặp Bộ Y tế mới tạm tắt được (DRUG_INTERACTION_NOT_BYT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/drug-interactions/{id}/enable',
  tags: ['drug-interaction'],
  summary: '"Tương tác thuốc" — bật lại cặp Bộ Y tế đã tạm tắt',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), query: drugInteractionVersionQuerySchema },
  responses: {
    200: jsonResponse('Đã bật lại', envelope(drugInteractionItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug_interaction.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Version không khớp (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Chỉ cặp Bộ Y tế mới bật lại được (DRUG_INTERACTION_NOT_BYT)'),
  },
});

// ---------------------------------------------------------------------------------------------
// Liên thông tiêm chủng quốc gia (docs/DECISIONS.md #353)
// ---------------------------------------------------------------------------------------------
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-interop/status',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: có bật không (tự phục vụ)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinationInteropStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-interop/settings',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: công tắc và địa chỉ máy chủ, chung cả công ty',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinationInteropSettingsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
    409: errorResponse('Chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/vaccination-interop/settings',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: sửa cấu hình; đổi địa chỉ thì tắt gửi và phải kiểm tra kết nối lại',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updateVaccinationInteropSettingsRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinationInteropSettingsResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    409: errorResponse('Chưa bật gói Tiêm chủng, hoặc chưa có tài khoản nào kết nối thành công (VACCINATION_INTEROP_SEND_LOCKED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-interop/accounts',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: tài khoản của từng chi nhánh (không trả mật khẩu)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listVaccinationInteropAccountsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
    409: errorResponse('Chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/vaccination-interop/accounts/{branchId}',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: lưu tài khoản của một chi nhánh',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ branchId: z.string().uuid() }), body: { content: { 'application/json': { schema: saveVaccinationInteropAccountRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(listVaccinationInteropAccountsResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy chi nhánh'),
    409: errorResponse('Chưa bật gói Tiêm chủng'),
    422: errorResponse('Lần đầu chưa nhập mật khẩu (VACCINATION_INTEROP_PASSWORD_REQUIRED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-interop/accounts/{branchId}/test',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: "Kiểm tra kết nối", kết quả nằm ở outcome',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ branchId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinationInteropActionResultSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy chi nhánh'),
    409: errorResponse('Chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-interop/submissions',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: mũi tiêm gửi của chi nhánh đang làm việc, tối đa 93 ngày',
  security: [{ bearerAuth: [] }],
  request: { query: listVaccinationSubmissionsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listVaccinationSubmissionsResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccination.record'),
    409: errorResponse('Chưa bật gói Tiêm chủng'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-interop/submissions/{id}/send',
  tags: ['vaccination-interop'],
  summary: 'Liên thông tiêm chủng quốc gia: "Gửi ngay" / "Gửi lại" một mũi',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinationSubmissionActionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền vaccination.record'),
    404: errorResponse('Không tìm thấy mũi tiêm ở chi nhánh này'),
    409: errorResponse('Chưa bật gửi (VACCINATION_INTEROP_SEND_DISABLED), mũi đã gửi hoặc đang được gửi (VACCINATION_SUBMISSION_NOT_SENDABLE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/immunization-profile',
  tags: ['patient'],
  summary: 'Thông tin tiêm chủng quốc gia của bệnh nhân (#353), chung cả công ty',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(immunizationProfileResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
    404: errorResponse('Không tìm thấy bệnh nhân'),
    409: errorResponse('Chưa bật liên thông tiêm chủng (VACCINATION_INTEROP_DISABLED)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/patients/{patientId}/immunization-profile',
  tags: ['patient'],
  summary: 'Lưu thông tin tiêm chủng quốc gia; số định danh, dân tộc, quốc tịch ghi vào hồ sơ bệnh nhân',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: saveImmunizationProfileRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(immunizationProfileResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.update hoặc vaccination.record'),
    404: errorResponse('Không tìm thấy bệnh nhân'),
    409: errorResponse('Chưa bật liên thông, hồ sơ đã gộp, trùng số định danh, hoặc người khác vừa sửa'),
  },
});

// ---------------------------------------------------------------------------------------------
// Liên thông đơn thuốc quốc gia — cấu hình (docs/DECISIONS.md #242 GĐ3, mockup 8d)
// ---------------------------------------------------------------------------------------------
registry.registerPath({
  method: 'get',
  path: '/api/v1/prescription-interop/status',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — công tắc tổng "Có liên thông" (tự-phục vụ, mọi nhân viên đã đăng nhập)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionInteropStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/prescription-interop/settings',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — cấu hình (công tắc tổng, địa chỉ cổng, thời gian chờ, số lần thử lại)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionInteropSettingsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/prescription-interop/settings',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — sửa cấu hình (ghi nhật ký trước/sau)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updatePrescriptionInteropSettingsRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionInteropSettingsResponseSchema)),
    400: errorResponse('Địa chỉ không phải https, thời gian chờ/số lần thử ngoài khoảng, hoặc không có gì để cập nhật'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/prescription-interop/facilities',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — mã liên thông cơ sở của từng chi nhánh (mật khẩu không bao giờ trả về)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listInteropFacilitiesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/prescription-interop/facilities/{branchId}/credential',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — nhập/sửa mã + mật khẩu liên thông của cơ sở (chi nhánh). Mật khẩu mã hoá, chỉ ghi đè; bỏ trống khi đã có = giữ nguyên',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ branchId: z.string().uuid() }),
    body: { content: { 'application/json': { schema: saveInteropCredentialRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công, trả lại danh sách cơ sở', envelope(listInteropFacilitiesResponseSchema)),
    400: errorResponse('Mã trống/quá dài'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Chi nhánh không tồn tại hoặc thuộc công ty khác'),
    422: errorResponse('Lần đầu lưu mà thiếu mật khẩu (INTEROP_PASSWORD_REQUIRED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prescription-interop/facilities/{branchId}/login',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — "Kiểm tra kết nối"/"Đăng nhập lại": đăng nhập cơ sở trên cổng bằng mã + mật khẩu đã lưu, lưu token mới (không gửi đơn). Trả 200 kể cả khi cổng từ chối (xem outcome)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ branchId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Kết quả (OK/REJECTED/UNREACHABLE/NOT_CONFIGURED)', envelope(interopActionResultSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Chi nhánh không tồn tại hoặc thuộc công ty khác'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/prescription-interop/doctors',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — bác sĩ của chi nhánh đang làm việc kèm mã liên thông (mật khẩu không bao giờ trả về)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listInteropDoctorsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/prescription-interop/doctors/{userId}/credential',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — nhập/sửa mã + mật khẩu liên thông của bác sĩ (chung cả công ty). Chỉ bác sĩ của chi nhánh đang làm việc',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ userId: z.string().uuid() }),
    body: { content: { 'application/json': { schema: saveInteropCredentialRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công, trả lại danh sách bác sĩ', envelope(listInteropDoctorsResponseSchema)),
    400: errorResponse('Mã trống/quá dài'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Bác sĩ không tồn tại, thuộc chi nhánh khác hoặc công ty khác'),
    422: errorResponse('Lần đầu lưu mà thiếu mật khẩu (INTEROP_PASSWORD_REQUIRED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prescription-interop/doctors/{userId}/add-to-facility',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — "Thêm vào cơ sở" (API IV): thêm bác sĩ vào cơ sở của chi nhánh đang làm việc trên cổng (tự đăng nhập cơ sở nếu cần), rồi đăng nhập bác sĩ để lấy token. Trả 200 kể cả khi cổng từ chối',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ userId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Kết quả (OK/REJECTED/UNREACHABLE/NOT_CONFIGURED)', envelope(interopActionResultSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Bác sĩ không tồn tại, thuộc chi nhánh khác hoặc công ty khác'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prescription-interop/doctors/{userId}/remove-from-facility',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — "Xoá khỏi cơ sở" (API V): xoá bác sĩ khỏi cơ sở của chi nhánh đang làm việc trên cổng. Trả 200 kể cả khi cổng từ chối',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ userId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Kết quả (OK/REJECTED/UNREACHABLE/NOT_CONFIGURED)', envelope(interopActionResultSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Bác sĩ không tồn tại, thuộc chi nhánh khác hoặc công ty khác'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/prescription-interop',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — ô bổ sung bắt buộc khi gửi đơn (hình thức điều trị, đợt dùng thuốc, số thang, người giám hộ) + gợi ý tự điền + dải kiểm dữ liệu (#242 GĐ3, mockup 8a/8b). Công tắc liên thông tắt → enabled=false. Ghi nhật ký xem',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterInteropInfoResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
    404: errorResponse('Lượt khám không tồn tại, thuộc chi nhánh khác/công ty khác hoặc ngoài phạm vi dữ liệu'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/prescription-interop',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — lưu các ô bổ sung của từng loại đơn (và người giám hộ → hồ sơ bệnh nhân). Sửa được tới khi đơn được gửi; ghi nhật ký (chỉ tên ô). Công tắc liên thông tắt → 404',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: saveEncounterInteropInfoRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công, trả lại trạng thái mới', envelope(encounterInteropInfoResponseSchema)),
    400: errorResponse('Dữ liệu sai định dạng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.create, hoặc không có quyền sửa hồ sơ bệnh nhân khi gửi kèm người giám hộ (INTEROP_GUARDIAN_EDIT_FORBIDDEN)'),
    404: errorResponse('Lượt khám không tồn tại/thuộc chi nhánh khác/công ty khác, hoặc liên thông đang tắt'),
    409: errorResponse('Đơn đã gửi lên cổng nên khoá (INTEROP_INFO_LOCKED), hoặc hồ sơ bệnh nhân đã bị sửa (CONCURRENT_MODIFICATION)'),
    422: errorResponse('Loại đơn không có trong đơn, ngày ngược, hình thức điều trị ngoài danh mục'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/prescription-interop/submissions',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — hàng chờ gửi của chi nhánh đang làm việc (mockup 8c): mã đơn, bác sĩ ký, trạng thái, lỗi cổng nguyên văn, số mục dữ liệu còn thiếu',
  security: [{ bearerAuth: [] }],
  request: { query: listInteropSubmissionsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listInteropSubmissionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prescription-interop/submissions/{id}/send',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — "Gửi ngay" một đơn (cần bật "Gửi đơn lên cổng"). Trả 200 kể cả khi cổng từ chối/mất kết nối (xem outcome)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Kết quả (SENT/REJECTED/UNREACHABLE/NOT_CONFIGURED/NOT_READY)', envelope(interopSubmissionActionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.sign'),
    404: errorResponse('Đơn không tồn tại, thuộc chi nhánh khác/công ty khác hoặc do bác sĩ khác ký (phạm vi cá nhân)'),
    409: errorResponse('Chưa bật gửi (INTEROP_SEND_DISABLED), đơn đã gửi/đã đính chính hoặc đang được gửi (INTEROP_SUBMISSION_NOT_SENDABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prescription-interop/submissions/{id}/retry',
  tags: ['prescription-interop'],
  summary: 'Liên thông đơn thuốc — "Gửi lại" sau lỗi: đặt lại số lần thử về 0 rồi gửi ngay (cùng điều kiện với "Gửi ngay")',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Kết quả (SENT/REJECTED/UNREACHABLE/NOT_CONFIGURED/NOT_READY)', envelope(interopSubmissionActionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền prescription.sign'),
    404: errorResponse('Đơn không tồn tại, thuộc chi nhánh khác/công ty khác hoặc do bác sĩ khác ký (phạm vi cá nhân)'),
    409: errorResponse('Chưa bật gửi, đơn đã gửi/đã đính chính hoặc đang được gửi'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/suppliers',
  tags: ['drug'],
  summary: 'Nhà cung cấp (Kho Thuốc & Vật tư y tế GĐ1, docs/DECISIONS.md #146) — tạo mới, mã tự sinh',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createSupplierRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(supplierSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.create'),
  },
});

const listSuppliersQuerySchema = z.object({ includeInactive: z.enum(['true', 'false']).optional() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/suppliers',
  tags: ['drug'],
  summary: 'Danh sách Nhà cung cấp',
  security: [{ bearerAuth: [] }],
  request: { query: listSuppliersQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listSuppliersResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.read'),
  },
});

const supplierIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/suppliers/{id}',
  tags: ['drug'],
  summary: 'Lấy MỘT nhà cung cấp theo id — nhẹ hơn tải cả danh sách (phát hiện bản ghi bị người khác sửa lúc form Sửa đang mở)',
  security: [{ bearerAuth: [] }],
  request: { params: supplierIdParams },
  responses: {
    200: jsonResponse('Bản ghi hiện tại (kèm version mới nhất)', envelope(supplierSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/suppliers/{id}',
  tags: ['drug'],
  summary: 'Sửa/ẩn Nhà cung cấp — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: supplierIdParams,
    body: { content: { 'application/json': { schema: updateSupplierRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(supplierSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/warehouses',
  tags: ['drug'],
  summary: 'Kho (Kho Thuốc & Vật tư y tế GĐ1, docs/DECISIONS.md #146) — tạo mới, mã tự sinh',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createWarehouseRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(warehouseSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.create'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/warehouses',
  tags: ['drug'],
  summary: 'Danh sách Kho — mặc định chỉ kho của chi nhánh đang làm việc; allBranches=true liệt kê mọi chi nhánh tài khoản được gán (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { query: listWarehousesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listWarehousesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.read'),
  },
});

const warehouseIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/warehouses/transfer-destinations',
  tags: ['drug'],
  summary: 'Ô chọn KHO NHẬN ở form điều chuyển (docs/DECISIONS.md #233) — mọi kho đang hoạt động của công ty kể cả chi nhánh khác, chỉ trường tối thiểu',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listWarehouseTransferDestinationsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.create'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/warehouses/{id}',
  tags: ['drug'],
  summary: 'Lấy MỘT kho theo id — nhẹ hơn tải cả danh sách (phát hiện bản ghi bị người khác sửa lúc form Sửa đang mở)',
  security: [{ bearerAuth: [] }],
  request: { params: warehouseIdParams },
  responses: {
    200: jsonResponse('Bản ghi hiện tại (kèm version mới nhất)', envelope(warehouseSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/warehouses/{id}',
  tags: ['drug'],
  summary: 'Sửa/ẩn Kho — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: {
    params: warehouseIdParams,
    body: { content: { 'application/json': { schema: updateWarehouseRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(warehouseSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/floors',
  tags: ['clinic'],
  summary: 'Tạo tầng (docs/DECISIONS.md #055) — cấp cha tùy chọn của phòng',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createFloorRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(floorSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/floors',
  tags: ['clinic'],
  summary: 'Danh sách tầng (không phân trang — quy mô nhỏ)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listFloorsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

const floorIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/floors/{id}',
  tags: ['clinic'],
  summary: 'Sửa/khoá tầng — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: { params: floorIdParams, body: { content: { 'application/json': { schema: updateFloorRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(floorSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/exam-stations',
  tags: ['clinic'],
  summary: 'Tạo bàn khám/ghế (docs/DECISIONS.md #055) — cấp con bắt buộc thuộc 1 phòng',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createExamStationRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(examStationSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('roomId không tồn tại hoặc thuộc tenant khác'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/exam-stations',
  tags: ['clinic'],
  summary: 'Danh sách bàn khám/ghế theo 1 phòng (query roomId bắt buộc)',
  security: [{ bearerAuth: [] }],
  request: { query: listExamStationsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listExamStationsResponseSchema)),
    400: errorResponse('Thiếu query roomId'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

const examStationIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/exam-stations/{id}',
  tags: ['clinic'],
  summary: 'Sửa/khoá bàn khám/ghế — bắt buộc kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: { params: examStationIdParams, body: { content: { 'application/json': { schema: updateExamStationRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(examStationSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/rooms/options',
  tags: ['clinic'],
  summary: 'Danh sách phòng đang active, chiếu tối thiểu — tự-phục vụ, không cần clinic_config.* (#054)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listRoomOptionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/rooms/my-session',
  tags: ['clinic'],
  summary: 'Phòng làm việc hôm nay của chính actor — null nếu chưa chọn (#054)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(roomSessionSchema.nullable())),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/rooms/my-session',
  tags: ['clinic'],
  summary: 'Chọn/đổi phòng làm việc hôm nay của chính actor (#054)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: setRoomSessionRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(roomSessionSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    404: errorResponse('roomId không tồn tại, không active, hoặc thuộc tenant khác'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings',
  tags: ['clinic'],
  summary: 'Xem cấu hình phòng khám: giờ làm việc, độ dài slot (ADM-02, trừ mẫu in)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(clinicSettingsSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/backup-status',
  tags: ['clinic'],
  summary: 'S6-01 (ADM-04) — trạng thái sao lưu Postgres gần nhất, chỉ clinic_admin xem được (tái dùng clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(backupStatusResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encryption-key/status',
  tags: ['system'],
  summary: 'Khoá mã hoá hệ thống có khớp dữ liệu đã lưu không (#262) — mọi tài khoản đăng nhập hỏi được `state`; mã kiểm khoá chỉ trả cho quản trị',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(encryptionKeyStatusResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/backup-config',
  tags: ['clinic'],
  summary: 'Cấu hình sao lưu dữ liệu (#217) — bật/tắt, giờ chạy (giờ VN), số ngày giữ, thư mục đích (chỉ hiển thị), yêu cầu "Sao lưu ngay" đang chờ. `available=false` ở máy không có container sao lưu',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(backupConfigResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền system_backup.read'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/backup-config',
  tags: ['clinic'],
  summary: 'Sửa cấu hình sao lưu dữ liệu — ghi file cấu hình cho container sao lưu đọc lại (không cần khởi động lại); ghi audit trước/sau',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updateBackupConfigRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(backupConfigResponseSchema)),
    400: errorResponse('Giờ ngoài 0-23 hoặc số ngày giữ ngoài 1-365'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền system_backup.manage'),
    409: errorResponse('Máy này không chạy dịch vụ sao lưu (BACKUP_NOT_AVAILABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/backup-config/run-now',
  tags: ['clinic'],
  summary: '"Sao lưu ngay" — gửi yêu cầu cho container sao lưu (nhận trong vài chục giây); ghi audit',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Đã gửi yêu cầu', envelope(backupRunRequestResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền system_backup.manage'),
    409: errorResponse('Máy này không chạy dịch vụ sao lưu (BACKUP_NOT_AVAILABLE)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic/modules',
  tags: ['clinic'],
  summary: 'Gói chức năng bổ sung đang bật của công ty (#341) — tự-phục vụ, mọi user đã đăng nhập đọc được (web dùng để ẩn menu/tab khi gói tắt)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(clinicModulesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/deferred-payment-enabled',
  tags: ['clinic'],
  summary: 'Thu ngân cơ bản (Sprint 5/6) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /appointments/doctors #030)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(deferredPaymentStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/allow-staff-self-schedule-enabled',
  tags: ['clinic'],
  summary: '"Cấu hình chung" — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/deferred-payment-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(allowStaffSelfScheduleStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/cashier-shift-blind-close-enabled',
  tags: ['clinic'],
  summary: '"Chốt ca" — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/deferred-payment-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftBlindCloseStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/wallet-mixed-payment-enabled',
  tags: ['clinic'],
  summary: '"Trả hỗn hợp ví + tiền mặt/CK" — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(walletMixedPaymentStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/cashier-shift-required-enabled',
  tags: ['clinic'],
  summary: '"Yêu cầu mở ca trước khi thu tiền" — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/deferred-payment-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftRequiredStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/sidebar-auto-collapse-enabled',
  tags: ['clinic'],
  summary: '"Tự động thu gọn menu khi chuyển trang" — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/deferred-payment-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(sidebarAutoCollapseStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/solo-clinic-workflow-enabled',
  tags: ['clinic'],
  summary: '"Chế độ phòng khám 1 người" — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/deferred-payment-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(soloClinicWorkflowStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/pharmacy-stock-tracking-enabled',
  tags: ['clinic'],
  summary: '"Có kho thuốc" (Kho Thuốc GĐ5) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/solo-clinic-workflow-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(pharmacyStockTrackingStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/allow-free-text-prescription-enabled',
  tags: ['clinic'],
  summary: '"Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/pharmacy-stock-tracking-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(allowFreeTextPrescriptionStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/medication-guide-enabled',
  tags: ['clinic'],
  summary: '"Phiếu hướng dẫn dùng thuốc" (#351) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(medicationGuideStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/prescription-split-block-enabled',
  tags: ['clinic'],
  summary: '"Chặn kê liều lẻ cho thuốc không chia được" (#241) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/allow-free-text-prescription-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionSplitBlockStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/icd10-suggestion-enabled',
  tags: ['clinic'],
  summary: '"Gợi ý mã ICD-10 từ ô Chẩn đoán" — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /clinic-settings/allow-free-text-prescription-enabled)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(icd10SuggestionStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/insurance-enabled',
  tags: ['clinic'],
  summary: '"Áp dụng BHYT" (S2-04, #243) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(insuranceStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/follow-up-enabled',
  tags: ['clinic'],
  summary: '"Dùng Hẹn tái khám" (#285) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(followUpFeatureStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/lab-partner-enabled',
  tags: ['clinic'],
  summary: '"Dùng đối tác xét nghiệm" (#291) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(labPartnerFeatureStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/patient-documents-enabled',
  tags: ['clinic'],
  summary: '"Dùng Hình ảnh & Tài liệu" (#299) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(patientDocumentsFeatureStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/dicom-enabled',
  tags: ['clinic'],
  summary: '"Dùng tệp DICOM" (#299 bổ sung 6) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(dicomFeatureStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/adult-national-id-required',
  tags: ['clinic'],
  summary: '"Bắt buộc CCCD từ 18 tuổi" (#313) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(adultNationalIdRequiredStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/reception-infant-priority-suggestion',
  tags: ['clinic'],
  summary: '"Gợi ý ưu tiên trẻ dưới 2 tháng" (#339) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(receptionInfantPrioritySuggestionStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/stock-request-enabled',
  tags: ['clinic'],
  summary: '"Dùng yêu cầu cấp hàng" (#298) — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestFeatureStatusSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

const insuranceCardParams = z.object({ patientId: z.string().uuid(), cardId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/billing/invoices/{encounterId}/insurance',
  tags: ['billing'],
  summary: 'Thẻ BHYT đã chụp của lượt khám để IN trên phiếu thu (S2-04, #243) — null khi công tắc "Áp dụng BHYT" tắt',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ encounterId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterInsuranceSchema.nullable())),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền invoice.read'),
    404: errorResponse('Không tìm thấy lượt khám trong chi nhánh đang làm việc'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/care-episode-flags',
  tags: ['patient'],
  summary: 'Loại hồ sơ dài hạn đang mở của bệnh nhân (#359) — chỉ để hiện nhãn, không có tên, ghi chú, lượt khám',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(careEpisodeFlagsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc lượt khám (không tồn tại, thuộc công ty khác, hoặc lượt đang dở ở chi nhánh khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/care-episodes',
  tags: ['patient'],
  summary: 'Hồ sơ quản lý dài hạn của bệnh nhân (thai kỳ, #359) — chung cả công ty, đang mở đứng đầu',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(careEpisodeListResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.read'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc lượt khám (không tồn tại, thuộc công ty khác, hoặc lượt đang dở ở chi nhánh khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes',
  tags: ['patient'],
  summary: 'Mở hồ sơ dài hạn (#359) — chi nhánh phải bật Sản phụ khoa; mỗi người bệnh một hồ sơ đang mở mỗi loại',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: openCareEpisodeRequestSchema } } } },
  responses: {
    201: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc lượt khám (không tồn tại, thuộc công ty khác, hoặc lượt đang dở ở chi nhánh khác)'),
    409: errorResponse('Đã có hồ sơ đang mở (CARE_EPISODE_ALREADY_OPEN), chi nhánh không bật Sản phụ khoa (SPECIALTY_NOT_ENABLED), lượt khám thuộc hồ sơ khác, hoặc hồ sơ bệnh nhân đã gộp'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/pregnancy',
  tags: ['patient'],
  summary: 'Cập nhật thai kỳ (#361): ngày dự sinh, số thai, ghi chú — đổi ngày dự sinh đã có thì bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }), body: { content: { 'application/json': { schema: updatePregnancyEpisodeRequestSchema } } } },
  responses: {
    200: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc bé (không tồn tại, thuộc công ty khác)'),
    409: errorResponse('Hồ sơ đã đóng (CARE_EPISODE_CLOSED) hoặc người khác vừa sửa (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/risk',
  tags: ['patient'],
  summary: 'Yếu tố nguy cơ và mức nguy cơ của thai kỳ (#361)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }), body: { content: { 'application/json': { schema: savePregnancyRiskRequestSchema } } } },
  responses: {
    200: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc bé (không tồn tại, thuộc công ty khác)'),
    409: errorResponse('Hồ sơ đã đóng (CARE_EPISODE_CLOSED) hoặc người khác vừa sửa (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/infants/{infantId}/patient',
  tags: ['patient'],
  summary: 'Tạo hồ sơ bệnh nhân cho một bé của lần sinh (#361); chi nhánh có loại Nhi thì ghi luôn tiền sử sinh',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid(), infantId: z.string().uuid() }), body: { content: { 'application/json': { schema: registerInfantRequestSchema } } } },
  responses: {
    201: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc bé (không tồn tại, thuộc công ty khác)'),
    409: errorResponse('Bé đã có hồ sơ hoặc người khác vừa sửa (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/close',
  tags: ['patient'],
  summary: 'Đóng hồ sơ dài hạn (#359)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }), body: { content: { 'application/json': { schema: closeCareEpisodeRequestSchema } } } },
  responses: {
    200: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc lượt khám (không tồn tại, thuộc công ty khác, hoặc lượt đang dở ở chi nhánh khác)'),
    409: errorResponse('Hồ sơ đã đóng (CARE_EPISODE_CLOSED) hoặc đã được người khác cập nhật'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/reopen',
  tags: ['patient'],
  summary: 'Mở lại hồ sơ dài hạn đóng nhầm, bắt buộc lý do (#359)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }), body: { content: { 'application/json': { schema: reopenCareEpisodeRequestSchema } } } },
  responses: {
    200: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc lượt khám (không tồn tại, thuộc công ty khác, hoặc lượt đang dở ở chi nhánh khác)'),
    409: errorResponse('Đang có hồ sơ cùng loại khác mở (CARE_EPISODE_ALREADY_OPEN) hoặc đã được người khác cập nhật'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/attach',
  tags: ['patient'],
  summary: 'Gắn lượt khám vào hồ sơ đang mở (#359) — chỉ đổi liên kết, không sửa bệnh án đã ký',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }), body: { content: { 'application/json': { schema: attachCareEpisodeEncountersRequestSchema } } } },
  responses: {
    200: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc lượt khám (không tồn tại, thuộc công ty khác, hoặc lượt đang dở ở chi nhánh khác)'),
    409: errorResponse('Hồ sơ đã đóng, hoặc lượt khám đã huỷ/đang thuộc hồ sơ khác (CARE_EPISODE_ENCOUNTER_CONFLICT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/detach',
  tags: ['patient'],
  summary: 'Gỡ lượt khám khỏi hồ sơ (#359)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }), body: { content: { 'application/json': { schema: detachCareEpisodeEncounterRequestSchema } } } },
  responses: {
    200: jsonResponse('Danh sách hồ sơ sau khi lưu', envelope(careEpisodeListResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (CARE_EPISODE_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền care_episode.manage'),
    404: errorResponse('Không tìm thấy bệnh nhân, hồ sơ hoặc lượt khám (không tồn tại, thuộc công ty khác, hoặc lượt đang dở ở chi nhánh khác)'),
    409: errorResponse('Lượt khám không còn gắn vào hồ sơ này (CARE_EPISODE_ENCOUNTER_CONFLICT)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/birth-history',
  tags: ['patient'],
  summary: 'Tiền sử sinh của bệnh nhân (gói Nhi N1, #330) — dữ liệu theo bệnh nhân, chung cả công ty; branchAllowsWrite cho biết chi nhánh đang làm việc có loại Nhi để ghi không',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(birthHistoryResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_birth_history.read'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/patients/{patientId}/birth-history',
  tags: ['patient'],
  summary: 'Ghi tiền sử sinh (gói Nhi N1, #330) — không version = tạo mới, có version = sửa; chỉ ở chi nhánh loại Nhi',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: saveBirthHistoryRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(birthHistoryResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ hoặc không có thông tin nào'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_birth_history.update'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('Chi nhánh không phải loại Nhi (SPECIALTY_NOT_ENABLED), hồ sơ đã gộp, hoặc dữ liệu đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/obgyn-history',
  tags: ['patient'],
  summary: 'Tiền sử sản phụ khoa (gói Sản phụ khoa S1, #360) — chung cả công ty; phần hạn chế bị bỏ khi người gọi không được xem (hasHidden)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(obgynHistoryResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_obgyn_history.read'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/patients/{patientId}/obgyn-history',
  tags: ['patient'],
  summary: 'Ghi tiền sử sản phụ khoa (#360) — không version = tạo mới, có version = sửa; chỉ ở chi nhánh loại Sản phụ khoa',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: saveObgynHistoryRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(obgynHistoryResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_obgyn_history.update'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('Chi nhánh không phải loại Sản phụ khoa (SPECIALTY_NOT_ENABLED), hồ sơ đã gộp, hoặc dữ liệu đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/gynecological-exam',
  tags: ['encounter'],
  summary: 'Phiếu khám phụ khoa của lượt khám (#360)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(gynecologicalExamResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền gynecological_exam.read'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc công ty khác, hoặc ở chi nhánh khác)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/gynecological-exam',
  tags: ['encounter'],
  summary: 'Ghi phiếu khám phụ khoa lúc đang khám (#360)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: saveGynecologicalExamRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(gynecologicalExamResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền gynecological_exam.update'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc công ty khác, hoặc ở chi nhánh khác)'),
    409: errorResponse('Lượt khám không dùng phiếu này (GYNECOLOGICAL_EXAM_NOT_APPLICABLE), chưa bắt đầu khám, đã ký, hoặc đã được người khác cập nhật'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/gynecological-exam/amend',
  tags: ['encounter'],
  summary: 'Đính chính phiếu khám phụ khoa sau khi hoàn tất khám (#360)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: amendGynecologicalExamRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(gynecologicalExamResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền gynecological_exam.update'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc công ty khác, hoặc ở chi nhánh khác)'),
    409: errorResponse('Lượt khám không dùng phiếu này (GYNECOLOGICAL_EXAM_NOT_APPLICABLE) hoặc đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/antenatal-exam',
  tags: ['encounter'],
  summary: 'Phiếu khám thai của lượt khám (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(antenatalExamResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_exam.read'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc công ty khác, hoặc ở chi nhánh khác)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/antenatal-exam',
  tags: ['encounter'],
  summary: 'Ghi phiếu khám thai lúc đang khám (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: saveAntenatalExamRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(antenatalExamResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_exam.update'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc công ty khác, hoặc ở chi nhánh khác)'),
    409: errorResponse('Lượt khám không dùng phiếu này (ANTENATAL_EXAM_NOT_APPLICABLE), chưa bắt đầu khám, đã ký, hoặc đã được người khác cập nhật'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/antenatal-exam/amend',
  tags: ['encounter'],
  summary: 'Đính chính phiếu khám thai sau khi hoàn tất khám (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: amendAntenatalExamRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(antenatalExamResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_exam.update'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc công ty khác, hoặc ở chi nhánh khác)'),
    409: errorResponse('Lượt khám không dùng phiếu này (ANTENATAL_EXAM_NOT_APPLICABLE) hoặc đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/antenatal-visits',
  tags: ['care-episode'],
  summary: 'Diễn biến thai kỳ: các lần khám thai của một hồ sơ (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(antenatalVisitListResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_exam.read'),
    404: errorResponse('Không tìm thấy hồ sơ thai kỳ (không tồn tại hoặc thuộc công ty khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/antenatal-schedule',
  tags: ['encounter'],
  summary: 'Danh mục mốc khám thai, lịch khám, dấu hiệu nguy hiểm (#362)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(antenatalScheduleResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_exam.read'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/antenatal-schedule',
  tags: ['encounter'],
  summary: 'Sửa danh mục mốc khám thai (#362)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: saveAntenatalScheduleRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(antenatalScheduleResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền reference_catalog.manage'),
    400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)'),
    409: errorResponse('Người khác vừa cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/milestones',
  tags: ['care-episode'],
  summary: 'Mốc khám và sàng lọc của một thai kỳ (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(antenatalMilestoneListResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_exam.read'),
    404: errorResponse('Không tìm thấy hồ sơ thai kỳ hoặc mốc (không tồn tại hoặc thuộc công ty khác)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/patients/{patientId}/care-episodes/{id}/milestones/{key}',
  tags: ['care-episode'],
  summary: 'Đánh dấu tay một mốc: làm nơi khác, từ chối, bỏ dấu (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid(), id: z.string().uuid(), key: z.string() }), body: { content: { 'application/json': { schema: markAntenatalMilestoneRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(antenatalMilestoneListResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_exam.update'),
    400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)'),
    404: errorResponse('Không tìm thấy hồ sơ thai kỳ hoặc mốc (không tồn tại hoặc thuộc công ty khác)'),
    409: errorResponse('Người khác vừa cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

/** Phụ khoa ngoài thai kỳ (#368). Khai theo bảng vì các đường dẫn cùng một khuôn phản hồi. */
const idParams = (name = 'id') => z.object({ [name]: z.string().uuid() });
const savedEntrySchema = z.object({ id: z.string().uuid() });
const GYN_CARE_PATHS: { method: 'get' | 'post' | 'put'; path: string; summary: string; permission: string; params?: string; query?: z.AnyZodObject; body?: z.ZodTypeAny; response: z.ZodTypeAny; created?: boolean }[] = [
  { method: 'get', path: 'patients/{id}/gyn-care', summary: 'Tầm soát cổ tử cung, tránh thai, thủ thuật của người bệnh, mọi chi nhánh', permission: 'gyn_care.read', params: 'id', query: gynCareQuerySchema, response: gynCareResponseSchema },
  { method: 'get', path: 'patients/{id}/gyn-due', summary: 'Ngày cần hẹn khám phụ khoa, không nói vì việc gì', permission: 'gyn_follow_up.read', params: 'id', response: gynDueResponseSchema },
  { method: 'post', path: 'patients/{id}/cervical-screenings', summary: 'Ghi kết quả tầm soát làm nơi khác', permission: 'gyn_care.update', params: 'id', body: saveExternalScreeningRequestSchema, response: savedEntrySchema, created: true },
  { method: 'put', path: 'cervical-screenings/{id}', summary: 'Sửa kết quả tầm soát làm nơi khác', permission: 'gyn_care.update', params: 'id', body: saveExternalScreeningRequestSchema, response: savedEntrySchema },
  { method: 'put', path: 'cervical-screenings/{id}/next-step', summary: 'Bác sĩ xác nhận việc tiếp theo và ngày hẹn', permission: 'gyn_care.update', params: 'id', body: confirmScreeningStepRequestSchema, response: savedEntrySchema },
  { method: 'post', path: 'cervical-screenings/{id}/void', summary: 'Xoá kết quả nơi khác ghi nhầm', permission: 'gyn_care.update', params: 'id', body: voidGynCareEntryRequestSchema, response: savedEntrySchema },
  { method: 'post', path: 'patients/{id}/contraceptive-uses', summary: 'Ghi biện pháp tránh thai đặt nơi khác hoặc đã dùng', permission: 'gyn_care.update', params: 'id', body: saveExternalContraceptiveRequestSchema, response: savedEntrySchema, created: true },
  { method: 'post', path: 'patients/{id}/contraceptive-injections', summary: 'Ghi mũi tiêm tránh thai', permission: 'gyn_care.support', params: 'id', body: createInjectionRequestSchema, response: savedEntrySchema, created: true },
  { method: 'post', path: 'contraceptive-uses/{id}/stop', summary: 'Ngừng biện pháp tránh thai', permission: 'gyn_care.update', params: 'id', body: stopContraceptiveRequestSchema, response: savedEntrySchema },
  { method: 'post', path: 'contraceptive-uses/{id}/void', summary: 'Xoá biện pháp ghi nhầm', permission: 'gyn_care.update', params: 'id', body: voidGynCareEntryRequestSchema, response: savedEntrySchema },
  { method: 'get', path: 'gyn-supplies', summary: 'Mặt hàng và lô còn tồn ở chi nhánh, không có giá vốn', permission: 'gyn_care.support', query: gynSupplyOptionsQuerySchema, response: gynSupplyOptionsResponseSchema },
  { method: 'get', path: 'contraceptive-types', summary: 'Danh mục loại tránh thai', permission: 'reference_catalog.read', response: listContraceptiveTypesResponseSchema },
  { method: 'post', path: 'contraceptive-types', summary: 'Thêm loại tránh thai của phòng khám', permission: 'reference_catalog.manage', body: saveContraceptiveTypeRequestSchema, response: listContraceptiveTypesResponseSchema, created: true },
  { method: 'put', path: 'contraceptive-types/{id}', summary: 'Sửa loại tránh thai phòng khám thêm', permission: 'reference_catalog.manage', params: 'id', body: saveContraceptiveTypeRequestSchema, response: listContraceptiveTypesResponseSchema },
  { method: 'get', path: 'procedures/{id}', summary: 'Phiếu thủ thuật của một dòng chỉ định', permission: 'gyn_care.read', params: 'id', response: procedureViewSchema },
  { method: 'put', path: 'procedures/{id}', summary: 'Lưu nháp phiếu thủ thuật', permission: 'procedure_record.update', params: 'id', body: saveProcedureRequestSchema, response: procedureViewSchema },
  { method: 'post', path: 'procedures/{id}/sign', summary: 'Ký phiếu thủ thuật', permission: 'procedure_record.update', params: 'id', body: saveProcedureRequestSchema, response: procedureViewSchema },
  { method: 'post', path: 'procedures/{id}/amend', summary: 'Đính chính phiếu đã ký', permission: 'procedure_record.update', params: 'id', body: amendProcedureRequestSchema, response: procedureViewSchema },
  { method: 'post', path: 'procedures/{id}/observations', summary: 'Ghi một lần theo dõi sau thủ thuật', permission: 'gyn_care.support', params: 'id', body: procedureObservationInputSchema, response: procedureViewSchema, created: true },
  { method: 'get', path: 'gyn-follow-ups', summary: 'Danh sách theo dõi phụ khoa của chi nhánh', permission: 'gyn_follow_up.read', query: listGynFollowUpsQuerySchema, response: listGynFollowUpsResponseSchema },
  { method: 'get', path: 'gyn-follow-ups/{patientId}/contacts', summary: 'Nhật ký cuộc gọi nhắc khám phụ khoa', permission: 'gyn_follow_up.read', params: 'patientId', response: listPregnancyContactsResponseSchema },
  { method: 'post', path: 'gyn-follow-ups/{patientId}/contacts', summary: 'Ghi một cuộc gọi nhắc khám phụ khoa', permission: 'gyn_follow_up.contact', params: 'patientId', body: createPregnancyContactRequestSchema, response: listPregnancyContactsResponseSchema },
];
for (const p of GYN_CARE_PATHS) {
  registry.registerPath({
    method: p.method,
    path: `/api/v1/${p.path}`,
    tags: ['gyn-care'],
    summary: `${p.summary} (#368)`,
    security: [{ bearerAuth: [] }],
    request: { ...(p.params ? { params: idParams(p.params) } : {}), ...(p.query ? { query: p.query } : {}), ...(p.body ? { body: { content: { 'application/json': { schema: p.body } } } } : {}) },
    responses: {
      [p.created ? 201 : 200]: jsonResponse('Thành công', envelope(p.response)),
      ...(p.body || p.query ? { 400: errorResponse('Dữ liệu không hợp lệ (OBGYN_INVALID)') } : {}),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${p.permission}`),
      ...(p.params ? { 404: errorResponse('Không tìm thấy (không tồn tại, thuộc công ty khác, hoặc ghi vào chi nhánh khác)') } : {}),
      ...(p.body ? { 409: errorResponse('Không còn ghi được (GYN_CARE_CONFLICT, PARACLINICAL_PAYMENT_REQUIRED) hoặc người khác vừa cập nhật (CONCURRENT_MODIFICATION)') } : {}),
    },
  });
}

const RESTRICTED_ICD10_PATHS: { method: 'get' | 'post' | 'delete'; path: string; summary: string; permission: string; body?: z.ZodTypeAny }[] = [
  { method: 'get', path: 'restricted-icd10-codes', summary: 'Danh mục mã bệnh hạn chế xem: mã mặc định và mã phòng khám thêm', permission: 'reference_catalog.read' },
  { method: 'post', path: 'restricted-icd10-codes', summary: 'Thêm mã bệnh hạn chế xem', permission: 'reference_catalog.manage', body: addRestrictedIcd10RequestSchema },
  { method: 'delete', path: 'restricted-icd10-codes/{id}', summary: 'Bỏ mã phòng khám đã thêm', permission: 'reference_catalog.manage' },
];
for (const p of RESTRICTED_ICD10_PATHS) {
  registry.registerPath({
    method: p.method,
    path: `/api/v1/${p.path}`,
    tags: ['restricted-diagnosis'],
    summary: `${p.summary} (#373)`,
    security: [{ bearerAuth: [] }],
    request: { ...(p.method === 'delete' ? { params: idParams('id') } : {}), ...(p.body ? { body: { content: { 'application/json': { schema: p.body } } } } : {}) },
    responses: {
      [p.body ? 201 : 200]: jsonResponse('Danh sách sau khi thực hiện', envelope(listRestrictedIcd10ResponseSchema)),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${p.permission}`),
      ...(p.method === 'delete' ? { 404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc công ty khác)') } : {}),
      ...(p.body ? { 422: errorResponse('Mã không có trong danh mục hoặc đã hạn chế rồi (RESTRICTED_ICD10_INVALID)') } : {}),
    },
  });
}

registry.registerPath({
  method: 'get',
  path: '/api/v1/gyn-follow-ups/export',
  tags: ['gyn-care'],
  summary: 'Xuất Excel danh sách theo dõi phụ khoa (#368)',
  security: [{ bearerAuth: [] }],
  request: { query: exportGynFollowUpsQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền gyn_follow_up.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{id}/abortion-record',
  tags: ['abortion-record'],
  summary: 'Hồ sơ phá thai của lượt khám; người không được xem nhận visible = false (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(abortionEncounterResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_obgyn_history.read'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/abortion-record',
  tags: ['abortion-record'],
  summary: 'Bác sĩ ghi một phần: tuổi thai và phương pháp, cam kết, thủ thuật, lần dùng thuốc, kết quả (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: saveAbortionRecordRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(abortionEncounterResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền abortion_record.update'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
    409: errorResponse('Hồ sơ đã ký hoặc chi nhánh chưa bật (ABORTION_RECORD_CONFLICT), chưa đủ điều kiện (ABORTION_NOT_ALLOWED), hoặc đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{id}/abortion-record/support',
  tags: ['abortion-record'],
  summary: 'Điều dưỡng, bác sĩ ghi tư vấn hoặc một lần theo dõi (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: saveAbortionSupportRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(abortionEncounterResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền abortion_record.support'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
    409: errorResponse('Hồ sơ đã ký hoặc chi nhánh chưa bật (ABORTION_RECORD_CONFLICT), chưa đủ điều kiện (ABORTION_NOT_ALLOWED), hoặc đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/abortion-record/sign',
  tags: ['abortion-record'],
  summary: 'Ký kết quả hoàn toàn, đóng thai kỳ, ghi tiền sử (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: signAbortionRecordRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(abortionEncounterResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền abortion_record.update'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
    409: errorResponse('Hồ sơ đã ký hoặc chi nhánh chưa bật (ABORTION_RECORD_CONFLICT), chưa đủ điều kiện (ABORTION_NOT_ALLOWED), hoặc đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/abortion-record/amend',
  tags: ['abortion-record'],
  summary: 'Đính chính một phần sau khi ký (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: amendAbortionRecordRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(abortionEncounterResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền abortion_record.update'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
    409: errorResponse('Hồ sơ đã ký hoặc chi nhánh chưa bật (ABORTION_RECORD_CONFLICT), chưa đủ điều kiện (ABORTION_NOT_ALLOWED), hoặc đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{id}/abortion-record/cancel',
  tags: ['abortion-record'],
  summary: 'Dừng hồ sơ khi chưa thực hiện (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: cancelAbortionRecordRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(abortionEncounterResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền abortion_record.update'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
    409: errorResponse('Hồ sơ đã ký hoặc chi nhánh chưa bật (ABORTION_RECORD_CONFLICT), chưa đủ điều kiện (ABORTION_NOT_ALLOWED), hoặc đã được người khác cập nhật (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/abortion-records',
  tags: ['abortion-record'],
  summary: 'Các hồ sơ phá thai của người bệnh, mọi chi nhánh (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(patientAbortionRecordsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_obgyn_history.read'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/abortion-follow-ups',
  tags: ['abortion-record'],
  summary: 'Danh sách chờ khám lại của chi nhánh, chỉ người bệnh mà người gọi được xem (#367)',
  security: [{ bearerAuth: [] }],
  request: { query: listAbortionFollowUpsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listAbortionFollowUpsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền pregnancy_follow_up.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/abortion-follow-ups/{id}/contacts',
  tags: ['abortion-record'],
  summary: 'Nhật ký gọi nhắc khám lại (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(listPregnancyContactsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền pregnancy_follow_up.read'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/abortion-follow-ups/{id}/contacts',
  tags: ['abortion-record'],
  summary: 'Ghi một cuộc gọi nhắc khám lại (#367)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: createAbortionContactRequestSchema } } } },
  responses: {
    201: jsonResponse('Lưu thành công', envelope(listPregnancyContactsResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền pregnancy_follow_up.contact'),
    404: errorResponse('Không tìm thấy, ở chi nhánh khác, hoặc người gọi không được xem thông tin hạn chế'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/pregnancy-follow-ups',
  tags: ['care-episode'],
  summary: 'Danh sách theo dõi thai kỳ của chi nhánh: việc cần hẹn, cuộc gọi gần nhất (#362)',
  security: [{ bearerAuth: [] }],
  request: { query: listPregnancyFollowUpsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listPregnancyFollowUpsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền pregnancy_follow_up.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/pregnancy-follow-ups/{id}/contacts',
  tags: ['care-episode'],
  summary: 'Nhật ký cuộc gọi của một thai kỳ (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(listPregnancyContactsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền pregnancy_follow_up.read'),
    404: errorResponse('Không tìm thấy hồ sơ thai kỳ đang mở ở chi nhánh đang làm việc'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/pregnancy-follow-ups/{id}/contacts',
  tags: ['care-episode'],
  summary: 'Ghi một cuộc gọi cho thai phụ (#362)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: createPregnancyContactRequestSchema } } } },
  responses: {
    201: jsonResponse('Lưu thành công', envelope(listPregnancyContactsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền pregnancy_follow_up.contact'),
    400: errorResponse('Thiếu ngày gọi lại hoặc ngày gọi lại trước hôm nay (OBGYN_INVALID)'),
    404: errorResponse('Không tìm thấy hồ sơ thai kỳ đang mở ở chi nhánh đang làm việc'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/antenatal-register',
  tags: ['care-episode'],
  summary: 'Sổ khám thai của chi nhánh theo mẫu A3/CSYT, 29 cột; phần hạn chế che theo người xem (#362)',
  security: [{ bearerAuth: [] }],
  request: { query: antenatalRegisterQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(antenatalRegisterResponseSchema)),
    400: errorResponse('Khoảng ngày sai hoặc dài hơn 1 năm'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_register.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/antenatal-register/export',
  tags: ['care-episode'],
  summary: 'Xuất Excel Sổ khám thai (tối đa 10.000 dòng, ghi nhật ký kiểm toán) (#362)',
  security: [{ bearerAuth: [] }],
  request: { query: antenatalRegisterQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    400: errorResponse('Khoảng ngày sai hoặc dài hơn 1 năm'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền antenatal_register.read'),
  },
});

/** Mô tả query của đường tham chiếu (bản thật là union theo `kind` có kiểm khoảng vẽ — `getGrowthReferenceCurveQuerySchema`; OpenAPI không biểu diễn được nên khai phẳng). */
const growthReferenceCurveDocQuery = z.object({
  indicator: growthIndicatorSchema,
  sex: growthSexSchema,
  kind: z.enum(['age', 'length']),
  fromMonths: z.coerce.number().optional(),
  toMonths: z.coerce.number().optional(),
  stepMonths: z.coerce.number().optional(),
  fromCm: z.coerce.number().optional(),
  toCm: z.coerce.number().optional(),
  stepCm: z.coerce.number().optional(),
  lying: z.enum(['true', 'false']).optional(),
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/growth/by-patient/{patientId}',
  tags: ['growth'],
  summary: 'Tăng trưởng WHO của bệnh nhân (gói Nhi N2, #332) — số đo cân nặng/chiều cao/vòng đầu qua mọi lượt khám còn hiệu lực (mọi chi nhánh, mới nhất trước) kèm Z-score, phân vị, nhãn; useCorrectedAge=false xem theo tuổi thực; ghi nhật ký xem',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), query: getPatientGrowthQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(patientGrowthResponseSchema)),
    400: errorResponse('patientId hoặc tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
    404: errorResponse('Bệnh nhân không có trong công ty'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/growth/by-patient/{patientId}/preview',
  tags: ['growth'],
  summary: 'Tính thử Z-score cho số đo đang nhập ở hộp sinh hiệu (gói Nhi N2, #332) — không ghi gì; số đo ở body vì là dữ liệu sức khoẻ; evaluation = null khi hồ sơ không có giới tính nam/nữ',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: previewGrowthRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(previewGrowthResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ hoặc không có số đo nào'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
    404: errorResponse('Bệnh nhân không có trong công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/growth/reference-curve',
  tags: ['growth'],
  summary: 'Đường −3, −2, 0, +2, +3 SD của WHO cho biểu đồ (gói Nhi N2, #332) — theo tháng tuổi hoặc theo chiều dài–cao (cân nặng/chiều dài–cao); dữ liệu công bố, không có dữ liệu bệnh nhân',
  security: [{ bearerAuth: [] }],
  request: { query: growthReferenceCurveDocQuery },
  responses: {
    200: jsonResponse('Thành công', envelope(growthReferenceCurveResponseSchema)),
    400: errorResponse('Chỉ số, giới tính hoặc khoảng vẽ không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read_clinical'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/insurance-cards',
  tags: ['patient'],
  summary: 'Danh sách thẻ BHYT của bệnh nhân + thẻ gợi ý cho lượt khám mới (S2-04, #243) — số thẻ hiện rõ cho người có patient.read',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(listInsuranceCardsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
    404: errorResponse('Không tìm thấy hồ sơ (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/insurance-cards',
  tags: ['patient'],
  summary: 'Thêm thẻ BHYT — chuẩn hoá số thẻ, sai định dạng chỉ cảnh báo mềm (warnings), vẫn lưu',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ patientId: z.string().uuid() }), body: { content: { 'application/json': { schema: createInsuranceCardRequestSchema } } } },
  responses: {
    200: jsonResponse('Thêm thành công', envelope(saveInsuranceCardResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.update'),
    404: errorResponse('Không tìm thấy hồ sơ'),
    409: errorResponse('Công tắc "Áp dụng BHYT" đang tắt (INSURANCE_DISABLED) hoặc hồ sơ đã gộp (PATIENT_ALREADY_MERGED)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/patients/{patientId}/insurance-cards/{cardId}',
  tags: ['patient'],
  summary: 'Sửa thẻ BHYT (kèm version) — trường vắng giữ nguyên, null xoá giá trị',
  security: [{ bearerAuth: [] }],
  request: { params: insuranceCardParams, body: { content: { 'application/json': { schema: updateInsuranceCardRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(saveInsuranceCardResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.update'),
    404: errorResponse('Không tìm thấy thẻ'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), công tắc tắt (INSURANCE_DISABLED) hoặc hồ sơ đã gộp'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/patients/{patientId}/insurance-cards/{cardId}',
  tags: ['patient'],
  summary: 'Xoá mềm thẻ BHYT (kèm ?version=)',
  security: [{ bearerAuth: [] }],
  request: { params: insuranceCardParams, query: z.object({ version: z.coerce.number().int().positive() }) },
  responses: {
    200: jsonResponse('Xoá thành công', envelope(z.object({ removed: z.boolean() }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.update'),
    404: errorResponse('Không tìm thấy thẻ'),
    409: errorResponse('version không khớp, công tắc tắt (INSURANCE_DISABLED) hoặc hồ sơ đã gộp'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/insurance-cards/{cardId}/photo',
  tags: ['patient'],
  summary: 'Upload ảnh thẻ BHYT (side=front|back) — chỉ JPG/PNG (kiểm magic byte), tối đa 3MB, kèm version',
  security: [{ bearerAuth: [] }],
  request: {
    params: insuranceCardParams,
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({
            file: z.string().openapi({ format: 'binary', description: 'Ảnh JPG hoặc PNG' }),
            side: z.enum(['front', 'back']),
            version: z.coerce.number().int().positive(),
          }),
        },
      },
    },
  },
  responses: {
    200: jsonResponse('Upload thành công', envelope(saveInsuranceCardResponseSchema)),
    400: errorResponse('Sai định dạng ảnh hoặc quá 3MB'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.update'),
    404: errorResponse('Không tìm thấy thẻ'),
    409: errorResponse('version không khớp, công tắc tắt (INSURANCE_DISABLED) hoặc hồ sơ đã gộp'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/clinic-settings',
  tags: ['clinic'],
  summary: 'Sửa cấu hình phòng khám — chỉ field có mặt trong body mới bị ghi đè',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updateClinicSettingsRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(clinicSettingsSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/code-templates',
  tags: ['clinic'],
  summary: '"Cấu hình mẫu mã phát sinh" (docs/DECISIONS.md #114) — 7 loại mã nghiệp vụ, kèm locked/mã kế tiếp minh hoạ',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listBusinessCodeTemplatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/code-templates/prescription-standard-readiness',
  tags: ['clinic'],
  summary: 'Mã đơn thuốc chuẩn Bộ Y tế (docs/DECISIONS.md #242) — chi nhánh nào đã/chưa có mã cơ sở KCB 5 chữ số để bật chế độ chuẩn',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionStandardReadinessResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/narcotic-prescription',
  tags: ['clinic'],
  summary: 'Cấu hình đơn “N”: công tắc, người được kê, người thêm được',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(narcoticSettingsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/clinic-settings/narcotic-prescription',
  tags: ['clinic'],
  summary: 'Sửa cấu hình đơn “N” (gửi phần thay đổi của danh sách; có hiệu lực ngay)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updateNarcoticSettingsRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(narcoticSettingsResponseSchema)),
    400: errorResponse('Người thêm vào không hoạt động hoặc không có quyền ký đơn'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/prescription-kind-mapping',
  tags: ['clinic'],
  summary: 'Bảng ánh xạ loại thuốc → loại đơn Bộ Y tế C/N/H/Y (docs/DECISIONS.md #242, giai đoạn 2) — hiện tại + mặc định',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(prescriptionKindMappingResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/clinic-settings/prescription-kind-mapping',
  tags: ['clinic'],
  summary: 'Sửa bảng ánh xạ loại thuốc → loại đơn (chỉ áp dụng cho đơn ký từ lúc lưu; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updatePrescriptionKindMappingRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(prescriptionKindMappingResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (dòng Đông y chỉ nhận Y hoặc C)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
  },
});

const businessCodeTypeParams = z.object({ codeType: businessCodeTypeSchema });

registry.registerPath({
  method: 'patch',
  path: '/api/v1/clinic-settings/code-templates/{codeType}',
  tags: ['clinic'],
  summary: '"Cấu hình mẫu mã phát sinh" — sửa khuôn mẫu 1 loại mã, "Số bắt đầu đếm" khoá sau lần dùng đầu',
  security: [{ bearerAuth: [] }],
  request: {
    params: businessCodeTypeParams,
    body: { content: { 'application/json': { schema: updateBusinessCodeTemplateRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(businessCodeTemplateItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    400: errorResponse('Khuôn mẫu sai cú pháp (BUSINESS_CODE_TEMPLATE_INVALID)'),
    409: errorResponse('Đã khoá — không sửa lại được "Số bắt đầu đếm" (BUSINESS_CODE_TEMPLATE_STARTING_VALUE_LOCKED)'),
    422: errorResponse('Không bật được chế độ Chuẩn Bộ Y tế: còn chi nhánh chưa có mã cơ sở KCB (PRESCRIPTION_STANDARD_MODE_NOT_READY)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-profile',
  tags: ['clinic'],
  summary: 'Xem thông tin phòng khám: tên, điện thoại, địa chỉ, email, mã số thuế, đơn vị tiền tệ, múi giờ, logo',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(clinicProfileSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/dashboard/owner',
  tags: ['report'],
  summary: 'Trang Tổng quan của chủ phòng khám (quyền dashboard.owner) — lượt khám, bệnh nhân mới, thực thu, phiếu chưa thu, giờ cao điểm, cảnh báo, hàng đợi; theo chi nhánh đang làm việc, so với kỳ trước',
  security: [{ bearerAuth: [] }],
  request: { query: ownerDashboardQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(ownerDashboardSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền dashboard.owner'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/follow-ups',
  tags: ['follow-up'],
  summary: 'Danh sách Hẹn tái khám (quyền follow_up.read; bác sĩ chỉ hẹn của lượt khám do mình khám) — theo tab Hôm nay/Quá hạn/Sắp tới/Tất cả, tìm kiếm, lọc bác sĩ, phân trang con trỏ, kèm số từng tab',
  security: [{ bearerAuth: [] }],
  request: { query: listFollowUpsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listFollowUpsResponseSchema)),
    400: errorResponse('Con trỏ phân trang hoặc tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền follow_up.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/follow-ups/export',
  tags: ['follow-up'],
  summary: 'Xuất Excel danh sách Hẹn tái khám đúng bộ lọc đang xem (tối đa 5.000 dòng, ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: listFollowUpsQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền follow_up.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/follow-ups/{encounterId}/reminders',
  tags: ['follow-up'],
  summary: 'Nhật ký các lần nhắc của một hẹn tái khám (mới nhất trước)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ encounterId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(listFollowUpRemindersResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền follow_up.read'),
    404: errorResponse('Không có hẹn tái khám này ở chi nhánh đang làm việc, hoặc ngoài phạm vi của bác sĩ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/follow-ups/{encounterId}/reminders',
  tags: ['follow-up'],
  summary: 'Ghi một lần nhắc hẹn tái khám (kết quả liên lạc + ghi chú); thời điểm và người ghi do máy chủ đặt. Kết quả NOT_RETURNING làm hẹn biến khỏi danh sách',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ encounterId: z.string().uuid() }),
    body: { content: { 'application/json': { schema: createFollowUpReminderRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ id: z.string().uuid(), remindedAt: z.string() }))),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền follow_up.remind'),
    404: errorResponse('Không có hẹn tái khám này ở chi nhánh đang làm việc, hoặc ngoài phạm vi'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/dashboard/reception',
  tags: ['report'],
  summary: 'Trang Tổng quan của lễ tân (quyền dashboard.reception) — lịch hẹn hôm nay, hàng đợi theo bác sĩ, lịch hẹn sắp tới, bác sĩ nghỉ, hẹn tái khám; theo chi nhánh đang làm việc',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(receptionDashboardSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền dashboard.reception'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/wallet/export',
  tags: ['report'],
  summary: 'Xuất Excel Ví tạm ứng đúng bộ lọc đang xem (quyền patient_wallet.settle, tối đa 5.000 dòng, ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: exportWalletsQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_wallet.settle'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/{supplierId}/ledger/export',
  tags: ['report'],
  summary: 'Xuất Excel Sổ công nợ của một nhà cung cấp/đối tác theo khoảng ngày (quyền supplier_debt.read, ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ supplierId: z.string().uuid() }), query: listSupplierDebtLedgerQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/summaries/export',
  tags: ['report'],
  summary: 'Xuất Excel Công nợ nhà cung cấp đúng bộ lọc đang xem (quyền supplier_debt.read, ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: exportSupplierDebtQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/balances/export',
  tags: ['report'],
  summary: 'Xuất Excel Tồn kho và Cảnh báo hạn dùng (hai sheet) đúng bộ lọc đang xem, chi nhánh đang làm việc (quyền stock_receipt.read, ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: exportStockBalancesQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/audit-log/export',
  tags: ['report'],
  summary: 'Xuất Excel Nhật ký kiểm toán đúng bộ lọc đang xem (quyền audit_log.read, tối đa 5.000 dòng, việc xuất cũng được ghi nhật ký)',
  security: [{ bearerAuth: [] }],
  request: { query: exportAuditLogQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền audit_log.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/daily',
  tags: ['report'],
  summary: 'Báo cáo ngày (quyền daily_report.read, #287) — hôm nay hoặc hôm qua giờ Việt Nam, theo chi nhánh đang làm hoặc nhiều chi nhánh (scope=all|pick cần thêm company_report.read): lượt khám, tiền thu theo phương thức, ghi nhận theo nhóm, phiếu chưa thu, ca thu ngân, thu chi tại quầy, kèm dòng cộng',
  security: [{ bearerAuth: [] }],
  request: { query: dailyReportQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(dailyReportSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền daily_report.read hoặc company_report.read'),
    404: errorResponse('Chi nhánh không thuộc công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/daily/export',
  tags: ['report'],
  summary: 'Xuất Excel Báo cáo ngày (cùng tham số và số liệu với màn hình; nhiều chi nhánh thì có sheet Tổng hợp và mỗi chi nhánh một sheet; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: dailyReportQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền daily_report.read hoặc company_report.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/visit-book',
  tags: ['report'],
  summary: 'Sổ khám bệnh — lượt khám ĐÃ HOÀN TẤT theo khoảng ngày (tối đa 366 ngày), lọc bác sĩ/mã ICD-10 chẩn đoán chính (tiền tố)/tìm tên-mã BN-SĐT, mới nhất trước, phân trang theo khoá, kèm tổng số dòng (quyền operations_report.read, #287; scope=all|pick cần thêm company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: visitBookQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(visitBookResponseSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
    404: errorResponse('Chi nhánh không thuộc công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/visit-book/export',
  tags: ['report'],
  summary: 'Xuất Excel Sổ khám bệnh đúng bộ lọc đang xem (tối đa 5.000 dòng mới nhất) (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: visitBookExportQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/peak-hours',
  tags: ['report'],
  summary: 'Giờ cao điểm — bản đồ nhiệt lượt khám theo thứ × giờ tiếp nhận, giờ cao điểm, ngày ít khách nhất, kèm thời gian chờ theo khung giờ và phân bố (quyền operations_report.read, #287; scope=all|pick cần thêm company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(peakHoursReportSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
    404: errorResponse('Chi nhánh không thuộc công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/peak-hours/export',
  tags: ['report'],
  summary: 'Xuất Excel Giờ cao điểm (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/waiting',
  tags: ['report'],
  summary: 'Thời gian chờ (tiếp nhận → vào khám) — trung bình, chờ quá 30 phút, chờ lâu nhất, theo bác sĩ và theo ngày (quyền operations_report.read, #287; scope=all|pick cần thêm company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(waitingReportSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
    404: errorResponse('Chi nhánh không thuộc công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/waiting/export',
  tags: ['report'],
  summary: 'Xuất Excel Thời gian chờ (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/cancellations',
  tags: ['report'],
  summary: 'Huỷ và không đến — lượt khám và lịch hẹn tách riêng, lý do huỷ, theo bác sĩ và theo ngày (quyền operations_report.read, #287; scope=all|pick cần thêm company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(cancellationReportSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
    404: errorResponse('Chi nhánh không thuộc công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/cancellations/export',
  tags: ['report'],
  summary: 'Xuất Excel Huỷ và không đến (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/follow-ups',
  tags: ['report'],
  summary: 'Tái khám — hẹn có ngày hẹn trong kỳ: đã đến, quá hạn chưa đến, còn chờ, không tái khám; theo bác sĩ; các lần nhắc theo kết quả (quyền operations_report.read, #287; scope=all|pick cần thêm company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(followUpReportSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
    404: errorResponse('Chi nhánh không thuộc công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/follow-ups/export',
  tags: ['report'],
  summary: 'Xuất Excel Tái khám (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/booking-sources',
  tags: ['report'],
  summary: 'Nguồn đặt lịch — lịch hẹn trong kỳ theo nguồn (điện thoại, online, walk-in): đã đến, huỷ, không đến, dời, tỉ lệ đến (quyền operations_report.read, #287; scope=all|pick cần thêm company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(bookingSourceReportSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
    404: errorResponse('Chi nhánh không thuộc công ty'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/operations/booking-sources/export',
  tags: ['report'],
  summary: 'Xuất Excel Nguồn đặt lịch (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { query: operationsPeriodQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền operations_report.read hoặc company_report.read'),
  },
});

// Trang báo cáo "Doanh thu" (#287): 5 báo cáo, mỗi báo cáo một route xem và một route xuất Excel.
const REVENUE_FORBIDDEN = 'Không có quyền revenue_report.read hoặc company_report.read';
const REVENUE_SCOPE_NOTE = '(quyền revenue_report.read, #287; scope=all|pick cần thêm company_report.read)';
const revenueReports: Array<{ path: string; label: string; summary: string; query: typeof revenuePeriodQuerySchema | typeof revenueByPeriodQuerySchema; schema: Parameters<typeof envelope>[0] }> = [
  { path: 'by-period', label: 'Doanh thu theo kỳ', summary: 'Doanh thu theo kỳ — hai cột Ghi nhận (theo ngày khám, sau chiết khấu) và Thực thu (theo ngày thu, thu trừ hoàn), chia 4 nhóm, gom theo ngày/tuần/tháng/quý, so với khoảng liền trước', query: revenueByPeriodQuerySchema, schema: revenueByPeriodReportSchema },
  { path: 'by-service', label: 'Doanh thu theo nhóm và dịch vụ', summary: 'Doanh thu theo nhóm và dịch vụ — số lượng và doanh thu ghi nhận của từng dịch vụ đã dùng, tỉ trọng', query: revenuePeriodQuerySchema, schema: revenueByServiceReportSchema },
  { path: 'by-method', label: 'Doanh thu theo phương thức', summary: 'Doanh thu theo phương thức thanh toán — thu, hoàn và thực thu theo ngày thu', query: revenuePeriodQuerySchema, schema: revenueByMethodReportSchema },
  { path: 'unpaid', label: 'Phiếu chưa thu', summary: 'Phiếu chưa thu của các lượt khám trong kỳ — cũ nhất trước, phân nhóm theo tuổi phiếu, số phải thu sau chiết khấu', query: revenuePeriodQuerySchema, schema: revenueUnpaidReportSchema },
  { path: 'by-cashier', label: 'Doanh thu theo thu ngân và chốt ca', summary: 'Doanh thu theo thu ngân và chốt ca — thu/hoàn theo người ghi nhận, số ca, chênh lệch kiểm đếm, danh sách ca', query: revenuePeriodQuerySchema, schema: revenueByCashierReportSchema },
];
for (const r of revenueReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/revenue/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} ${REVENUE_SCOPE_NOTE}`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(REVENUE_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/revenue/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(REVENUE_FORBIDDEN),
    },
  });
}

// Trang báo cáo "Bác sĩ" (#287): 3 báo cáo, mỗi báo cáo một route xem và một route xuất Excel.
const DOCTOR_FORBIDDEN = 'Không có quyền doctor_report.read hoặc company_report.read';
const doctorReports: Array<{ path: string; label: string; summary: string; schema: Parameters<typeof envelope>[0] }> = [
  { path: 'performance', label: 'Hiệu suất theo bác sĩ', summary: 'Hiệu suất theo bác sĩ — lượt khám đã hoàn tất, phút/lượt, doanh thu ghi nhận sinh ra, tỉ lệ có cận lâm sàng/thuốc/hẹn tái khám, xếp theo doanh thu; lọc theo Khoa', schema: doctorPerformanceReportSchema },
  { path: 'order-mix', label: 'Cơ cấu kê đơn và chỉ định', summary: 'Cơ cấu kê đơn và chỉ định theo bác sĩ — lượt có thuốc, số dòng thuốc, chỉ định cận lâm sàng tại phòng khám/ra ngoài, hẹn tái khám, 10 thuốc và 10 chỉ định nhiều nhất', schema: doctorOrderMixReportSchema },
  { path: 'hours', label: 'Giờ làm việc và lượt khám', summary: 'Giờ làm việc và lượt khám — ca đã xếp, nghỉ phép đã duyệt, ngày/lượt/phút khám thực tế, tỉ lệ sử dụng', schema: doctorHoursReportSchema },
];
for (const r of doctorReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/doctors/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} (quyền doctor_report.read, #287; scope=all|pick cần thêm company_report.read)`,
    security: [{ bearerAuth: [] }],
    request: { query: doctorReportQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(DOCTOR_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/doctors/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: doctorReportQuerySchema },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(DOCTOR_FORBIDDEN),
    },
  });
}

// Trang báo cáo "Bệnh nhân" (#287): 3 báo cáo, mỗi báo cáo một route xem và một route xuất Excel.
const PATIENT_FORBIDDEN = 'Không có quyền patient_report.read hoặc company_report.read';
const patientReports: Array<{ path: string; label: string; summary: string; schema: Parameters<typeof envelope>[0]; query?: typeof patientReturnRateQuerySchema }> = [
  { path: 'new-returning', label: 'Bệnh nhân mới và cũ', summary: 'Bệnh nhân mới và cũ — số bệnh nhân có khám, mới/cũ trên toàn công ty, số lượt khám mỗi bệnh nhân, khoảng cách từ lượt liền trước, theo tháng', schema: patientNewReturningReportSchema },
  { path: 'return-rate', label: 'Tỷ lệ quay lại', summary: 'Tỷ lệ bệnh nhân khám lại trong 30/90/180/365 ngày sau lượt khám đầu tiên trong kỳ, tách theo hẹn tái khám và tự quay lại; theo tháng, nhóm tuổi, nhóm bệnh (#352)', schema: patientReturnRateReportSchema, query: patientReturnRateQuerySchema },
  { path: 'demographics', label: 'Tuổi, giới và địa bàn', summary: 'Phân bố bệnh nhân có khám theo khoảng tuổi và giới, tỉnh/thành, phường/xã', schema: patientDemographicsReportSchema },
  { path: 'not-returning', label: 'Bệnh nhân không quay lại', summary: 'Bệnh nhân đã hẹn tái khám, quá hạn mà chưa quay lại — quá hạn lâu nhất trước, kèm số lần nhắc', schema: patientNotReturningReportSchema },
];
for (const r of patientReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/patients/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} (quyền patient_report.read, #287; scope=all|pick cần thêm company_report.read)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query ?? patientReportQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(PATIENT_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/patients/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query ?? patientReportQuerySchema },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(PATIENT_FORBIDDEN),
    },
  });
}

// Trang báo cáo "Chuyên môn" (#287): 2 báo cáo (tab "Dịch vụ đã dùng" dẫn sang báo cáo Doanh thu), mỗi báo cáo một route xem và một route xuất Excel.
const CLINICAL_FORBIDDEN = 'Không có quyền clinical_report.read hoặc company_report.read';
const clinicalReports: Array<{ path: string; label: string; summary: string; schema: Parameters<typeof envelope>[0]; query?: typeof clinicalSeasonQuerySchema }> = [
  { path: 'diagnoses', label: 'Cơ cấu chẩn đoán ICD-10', summary: 'Cơ cấu chẩn đoán ICD-10 — bệnh hay gặp (mã chính của lượt đã hoàn tất) và theo chương ICD-10', schema: clinicalDiagnosisReportSchema },
  { path: 'season', label: 'Mùa bệnh', summary: 'Mùa bệnh — lượt khám theo nhóm bệnh ICD-10 (hoặc từng mã) và từng tháng, so cùng kỳ năm trước, lọc theo nhóm tuổi (#352)', schema: clinicalSeasonReportSchema, query: clinicalSeasonQuerySchema },
  { path: 'paraclinical', label: 'Cận lâm sàng', summary: 'Cận lâm sàng — số chỉ định, thời gian trả kết quả, số quá hạn theo nhóm dịch vụ; dịch vụ nhiều nhất; chỉ định đang chờ quá hạn', schema: clinicalParaclinicalReportSchema },
];
for (const r of clinicalReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/clinical/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} (quyền clinical_report.read, #287; scope=all|pick cần thêm company_report.read)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query ?? clinicalReportQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(CLINICAL_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/clinical/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query ?? clinicalReportQuerySchema },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(CLINICAL_FORBIDDEN),
    },
  });
}

// "Kế hoạch vắc-xin" (#345): nhu cầu, bảng dự toán, tạo đơn đặt hàng, số còn bán được để cảnh báo thiếu hàng.
const vaccinePlanXlsx = { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string' as const, format: 'binary' } } } };
const vaccinePlanErrors = (permission: string) => ({
  400: errorResponse('Tham số không hợp lệ'),
  401: errorResponse('Thiếu hoặc sai access token'),
  403: errorResponse(`Không có quyền ${permission}`),
  409: vaccinePackOffError,
});
const vaccinePlanEstimateParams = z.object({ id: z.string().uuid() });
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-plan',
  tags: ['vaccine-plan'],
  summary: 'Nhu cầu vắc-xin của một chi nhánh trong kỳ tính từ hôm nay (quyền vaccine_plan.read, #345; chi nhánh khác cần thêm company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: vaccinePlanQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(vaccinePlanSchema)), 404: errorResponse('Chi nhánh không thuộc công ty'), ...vaccinePlanErrors('vaccine_plan.read') },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-plan/export',
  tags: ['vaccine-plan'],
  summary: 'Xuất Excel nhu cầu vắc-xin (cùng tham số với màn hình; ghi nhật ký)',
  security: [{ bearerAuth: [] }],
  request: { query: vaccinePlanQuerySchema },
  responses: { 200: vaccinePlanXlsx, ...vaccinePlanErrors('vaccine_plan.read') },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-plan/products/{drugId}',
  tags: ['vaccine-plan'],
  summary: 'Chi tiết một vắc-xin: nhu cầu theo từng khoảng, lô đang có, mũi gói đang được giữ (tối đa 100 dòng)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ drugId: z.string().uuid() }), query: vaccinePlanQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(vaccinePlanDetailSchema)), 404: errorResponse('Không phải vắc-xin của công ty'), ...vaccinePlanErrors('vaccine_plan.read') },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-plan/orders',
  tags: ['vaccine-plan'],
  summary: 'Tạo các đơn đặt hàng nhà cung cấp trong một lần (một đơn lỗi thì không đơn nào được tạo); gửi duyệt từ bảng dự toán thì bảng chuyển "Đã đặt hàng"',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createVaccinePlanOrdersRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã tạo đơn', envelope(createVaccinePlanOrdersResponseSchema)),
    404: errorResponse('Kho, nhà cung cấp hoặc bảng dự toán không thuộc chi nhánh đang làm'),
    422: errorResponse('Mặt hàng không phải vắc-xin trong danh mục'),
    ...vaccinePlanErrors('purchase_order.create'),
  },
});
for (const a of [
  { path: 'pack-sale', permission: 'vaccine_pack.sell', label: 'Bán gói tiêm' },
  { path: 'order', permission: 'clinical_order.create', label: 'Chỉ định tiêm' },
]) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/vaccine-plan/availability/${a.path}`,
    tags: ['vaccine-plan'],
    summary: `Số liều còn bán được tại chi nhánh đang làm, để màn ${a.label} cảnh báo thiếu hàng (không chặn)`,
    security: [{ bearerAuth: [] }],
    request: { query: z.object({ drugIds: z.string().openapi({ description: 'Các id mặt hàng, cách nhau bằng dấu phẩy' }) }) },
    responses: { 200: jsonResponse('Thành công', envelope(vaccineAvailabilitySchema)), ...vaccinePlanErrors(a.permission) },
  });
}
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-plan/estimates',
  tags: ['vaccine-plan'],
  summary: 'Danh sách bảng dự toán của một chi nhánh, mới nhất trước (tối đa 200)',
  security: [{ bearerAuth: [] }],
  request: { query: listVaccineEstimatesQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(listVaccineEstimatesResponseSchema)), ...vaccinePlanErrors('vaccine_plan.read') },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccine-plan/estimates',
  tags: ['vaccine-plan'],
  summary: 'Lập bảng dự toán cho chi nhánh đang làm; bỏ trống drugIds = mọi vắc-xin có nhu cầu trong kỳ',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createVaccineEstimateRequestSchema } } } },
  responses: { 200: jsonResponse('Đã lập', envelope(vaccineEstimateDetailSchema)), 422: errorResponse('Không có vắc-xin nào cần trong kỳ'), ...vaccinePlanErrors('vaccine_plan.estimate') },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-plan/estimates/{id}',
  tags: ['vaccine-plan'],
  summary: 'Chi tiết bảng dự toán',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinePlanEstimateParams },
  responses: { 200: jsonResponse('Thành công', envelope(vaccineEstimateDetailSchema)), 404: errorResponse('Không tìm thấy'), ...vaccinePlanErrors('vaccine_plan.read') },
});
registry.registerPath({
  method: 'put',
  path: '/api/v1/vaccine-plan/estimates/{id}',
  tags: ['vaccine-plan'],
  summary: 'Sửa tên, ghi chú, số cần đặt của bảng dự toán còn Nháp',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinePlanEstimateParams, body: { content: { 'application/json': { schema: updateVaccineEstimateRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã lưu', envelope(vaccineEstimateDetailSchema)),
    404: errorResponse('Không tìm thấy hoặc của chi nhánh khác'),
    ...vaccinePlanErrors('vaccine_plan.estimate'),
    409: errorResponse('Bảng vừa đổi ở nơi khác, đã đặt hàng (VACCINE_ESTIMATE_LOCKED) hoặc chưa bật gói Tiêm chủng'),
  },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccine-plan/estimates/{id}/export',
  tags: ['vaccine-plan'],
  summary: 'Xuất Excel bảng dự toán (ghi nhật ký)',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinePlanEstimateParams },
  responses: { 200: vaccinePlanXlsx, 404: errorResponse('Không tìm thấy'), ...vaccinePlanErrors('vaccine_plan.read') },
});

// Trang báo cáo "Tiêm chủng" (#344): 4 báo cáo, mỗi báo cáo một route xem và một route xuất Excel, thêm danh sách vắc-xin cho ô lọc.
const VACCINATION_REPORT_FORBIDDEN = 'Không có quyền vaccination_report.read hoặc company_report.read';
registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/vaccination/vaccines',
  tags: ['report'],
  summary: 'Danh sách vắc-xin cho ô lọc của báo cáo Tiêm chủng (quyền vaccination_report.read, #344)',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(vaccinationReportVaccinesSchema)), 401: errorResponse('Thiếu hoặc sai access token'), 403: errorResponse(VACCINATION_REPORT_FORBIDDEN), 409: vaccinePackOffError },
});
type ReportQuerySchema = typeof vaccinationReportQuerySchema | typeof vaccinationRegisterQuerySchema | typeof vaccinationRegisterExportQuerySchema | typeof vaccinationPacksQuerySchema;
const vaccinationReports: Array<{ path: string; label: string; schema: Parameters<typeof envelope>[0]; query: ReportQuerySchema; exportQuery: ReportQuerySchema }> = [
  { path: 'doses', label: 'Mũi đã tiêm', schema: vaccinationDoseReportSchema, query: vaccinationReportQuerySchema, exportQuery: vaccinationReportQuerySchema },
  { path: 'register', label: 'Sổ tiêm chi tiết', schema: vaccinationRegisterResponseSchema, query: vaccinationRegisterQuerySchema, exportQuery: vaccinationRegisterExportQuerySchema },
  { path: 'not-given', label: 'Không tiêm và phản ứng', schema: vaccinationNotGivenReportSchema, query: vaccinationReportQuerySchema, exportQuery: vaccinationReportQuerySchema },
  { path: 'packs', label: 'Gói và mũi đến hạn', schema: vaccinationPackReportSchema, query: vaccinationPacksQuerySchema, exportQuery: vaccinationPacksQuerySchema },
];
for (const r of vaccinationReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/vaccination/${r.path}`,
    tags: ['report'],
    summary: `Báo cáo Tiêm chủng — ${r.label} (quyền vaccination_report.read, #344; scope=all|pick cần thêm company_report.read)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(VACCINATION_REPORT_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
      409: vaccinePackOffError,
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/vaccination/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.exportQuery },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(VACCINATION_REPORT_FORBIDDEN),
      409: vaccinePackOffError,
    },
  });
}

// Trang báo cáo "Chất lượng và tuân thủ" (#290): 2 báo cáo (tab "Nhật ký kiểm toán" dẫn sang trang cũ), mỗi báo cáo một route xem và một route xuất Excel.
const QUALITY_FORBIDDEN = 'Không có quyền quality_report.read hoặc company_report.read';
const qualityReports: Array<{ path: string; label: string; summary: string; query: typeof qualityInteropQuerySchema | typeof qualityIncompleteQuerySchema; schema: Parameters<typeof envelope>[0] }> = [
  { path: 'incomplete', label: 'Lượt khám chưa hoàn tất', summary: 'Lượt khám chưa hoàn tất — ảnh chụp đến hôm nay: lượt chờ khám/đang khám từ các ngày trước, ca thu ngân mở từ các ngày trước, số phiếu chưa thu từ các ngày trước (không theo kỳ, chỉ phạm vi chi nhánh)', query: qualityIncompleteQuerySchema, schema: qualityIncompleteReportSchema },
  { path: 'interop', label: 'Liên thông đơn thuốc', summary: 'Liên thông đơn thuốc — đơn đã ký trong kỳ: đã gửi, chờ gửi, cổng từ chối, theo bác sĩ, danh sách đơn tồn kèm lỗi', query: qualityInteropQuerySchema, schema: qualityInteropReportSchema },
];
for (const r of qualityReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/quality/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} (quyền quality_report.read, #290; scope=all|pick cần thêm company_report.read)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(QUALITY_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/quality/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(QUALITY_FORBIDDEN),
    },
  });
}

// Trang báo cáo "Toàn hệ thống" (#287): 4 báo cáo, mỗi báo cáo một route xem và một route xuất Excel.
const SYSTEM_FORBIDDEN = 'Không có quyền company_report.read';
const systemReports: Array<{ path: string; label: string; summary: string; query: unknown; schema: Parameters<typeof envelope>[0] }> = [
  { path: 'overview', label: 'So sánh chi nhánh', summary: 'So sánh chi nhánh — lượt khám, bệnh nhân mới, ghi nhận, thực thu, chờ thu, thời gian chờ, tái khám, lãi gộp thuốc từng chi nhánh; so với kỳ trước; thực thu theo ngày; cơ cấu theo nhóm; cần chú ý', query: systemPeriodQuerySchema, schema: systemOverviewReportSchema },
  { path: 'ranking', label: 'Xếp hạng', summary: 'Xếp hạng dịch vụ, bác sĩ, thuốc và vật tư toàn phạm vi, kèm giá trị từng chi nhánh', query: systemPeriodQuerySchema, schema: systemRankingReportSchema },
  { path: 'monthly', label: 'Tổng hợp tháng', summary: 'Tổng hợp một tháng toàn phạm vi so với tháng trước, theo chi nhánh, cơ cấu theo nhóm và xu hướng 6 tháng', query: systemMonthlyQuerySchema, schema: systemMonthlyReportSchema },
  { path: 'cross', label: 'Khám chéo chi nhánh', summary: 'Bệnh nhân khám ở từ hai chi nhánh trong kỳ — tổng, theo cặp chi nhánh và danh sách (không hiện tiền)', query: systemPeriodQuerySchema, schema: systemCrossReportSchema },
];
for (const r of systemReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/system/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} (quyền company_report.read, #287)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query as typeof systemPeriodQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(SYSTEM_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/system/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query as typeof systemPeriodQuerySchema },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(SYSTEM_FORBIDDEN),
    },
  });
}

// Trang báo cáo "Thuốc và vật tư" (#287): 3 báo cáo mới, mỗi báo cáo một route xem và một route xuất Excel. 4 tab kho còn lại giữ route cũ.
const PHARMACY_FORBIDDEN = 'Không có quyền pharmacy_report.read hoặc company_report.read';
const pharmacyReports: Array<{ path: string; label: string; summary: string; query: unknown; schema: Parameters<typeof envelope>[0] }> = [
  { path: 'dispensed', label: 'Thuốc và vật tư đã phát', summary: 'Thuốc và vật tư đã phát theo mặt hàng — số lượng xuất theo phiếu xuất kho bán theo đơn, phần khách trả lại, thực phát, giá trị theo giá bán; lọc theo Loại', query: pharmacyReportQuerySchema, schema: pharmacyDispensedReportSchema },
  { path: 'margin', label: 'Lãi gộp thuốc và vật tư', summary: 'Lãi gộp thuốc và vật tư — tiền bán sau chiết khấu (trừ phần hoàn) trừ giá vốn thẻ kho, theo mặt hàng; lọc theo Loại', query: pharmacyReportQuerySchema, schema: pharmacyMarginReportSchema },
  { path: 'controlled', label: 'Thuốc kiểm soát đặc biệt', summary: 'Thuốc kiểm soát đặc biệt — tồn đầu kỳ, nhập, phát cho người bệnh, xuất khác, tồn cuối kỳ và từng lượt phát; lọc theo Phân loại', query: controlledReportQuerySchema, schema: pharmacyControlledReportSchema },
];
for (const r of pharmacyReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/pharmacy/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} (quyền pharmacy_report.read, #287; scope=all|pick cần thêm company_report.read)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query as typeof pharmacyReportQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(PHARMACY_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/pharmacy/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: r.query as typeof pharmacyReportQuerySchema },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(PHARMACY_FORBIDDEN),
    },
  });
}

// Báo cáo "Chi phí vật tư theo dịch vụ" (#297 GĐ4, màn 9): 2 tab, mỗi tab một route xem và một route xuất Excel.
const SERVICE_CONSUMPTION_REPORT_FORBIDDEN = 'Không có quyền service_consumption.report hoặc company_report.read';
const serviceConsumptionReports: Array<{ path: string; label: string; summary: string; schema: Parameters<typeof envelope>[0] }> = [
  { path: 'by-service', label: 'Chi phí vật tư theo dịch vụ', summary: 'Chi phí vốn vật tư và thuốc tiêu hao theo dịch vụ — số lượt, chi phí vốn, trung bình mỗi lượt, mặt hàng dùng nhiều nhất; lọc theo Dịch vụ và Bác sĩ', schema: serviceConsumptionByServiceReportSchema },
  { path: 'by-customer', label: 'Chi phí vật tư theo khách', summary: 'Chi phí vốn vật tư và thuốc tiêu hao theo từng lượt dịch vụ của từng khách; lọc theo Dịch vụ và Bác sĩ', schema: serviceConsumptionByCustomerReportSchema },
  { path: 'by-item', label: 'Chi phí vật tư theo vật tư', summary: 'Chi phí vốn theo từng mặt hàng đã dùng — số lượng, giá vốn trung bình, tỷ trọng, dịch vụ dùng; lọc theo Dịch vụ và Bác sĩ', schema: serviceConsumptionByItemReportSchema },
  { path: 'by-branch', label: 'Chi phí vật tư theo chi nhánh', summary: 'Số lượt, doanh thu, chi phí vốn và lãi gộp dịch vụ của từng chi nhánh trong phạm vi; gộp từ hai chi nhánh cần quyền xem báo cáo toàn công ty', schema: serviceConsumptionByBranchReportSchema },
];
for (const r of serviceConsumptionReports) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/service-consumption/${r.path}`,
    tags: ['report'],
    summary: `${r.summary} (quyền service_consumption.report, #297; scope=all|pick cần thêm company_report.read)`,
    security: [{ bearerAuth: [] }],
    request: { query: serviceConsumptionReportQuerySchema as unknown as typeof pharmacyReportQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(r.schema)),
      400: errorResponse('Tham số không hợp lệ'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(SERVICE_CONSUMPTION_REPORT_FORBIDDEN),
      404: errorResponse('Chi nhánh không thuộc công ty'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/reports/service-consumption/${r.path}/export`,
    tags: ['report'],
    summary: `Xuất Excel ${r.label} (cùng tham số và số liệu với màn hình; ghi nhật ký kiểm toán)`,
    security: [{ bearerAuth: [] }],
    request: { query: serviceConsumptionReportQuerySchema as unknown as typeof pharmacyReportQuerySchema },
    responses: {
      200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(SERVICE_CONSUMPTION_REPORT_FORBIDDEN),
    },
  });
}

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/dashboard/doctor',
  tags: ['report'],
  summary: 'Trang Tổng quan của bác sĩ (quyền dashboard.doctor, #286) — chỉ lượt khám do chính bác sĩ đăng nhập khám hôm nay: hàng chờ, đang khám, đã xong, kết quả mới chưa xem, hẹn tái khám; doanh thu sinh ra chỉ có khi phòng khám bật',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(doctorDashboardSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền dashboard.doctor'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reports/dashboard/cashier',
  tags: ['report'],
  summary: 'Trang Tổng quan của thu ngân (quyền dashboard.cashier) — phiếu chờ thu, tiền đã thu/đã hoàn/thực thu hôm nay, theo phương thức và theo giờ; theo chi nhánh đang làm việc',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(cashierDashboardSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền dashboard.cashier'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-profile/print-header',
  tags: ['clinic'],
  summary: 'Thu ngân cơ bản/Kê đơn — chiếu tối thiểu tự-phục vụ cho tiêu đề bản in (tên/địa chỉ/SĐT/logo in), mọi user đã đăng nhập đọc được (không cần clinic_config.read, đúng khuôn GET /appointments/doctors #030). `branchId` tuỳ chọn: địa chỉ/SĐT/tên chi nhánh của chứng từ (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { query: clinicPrintHeaderQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(clinicPrintHeaderSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/clinic-profile',
  tags: ['clinic'],
  summary: 'Sửa thông tin phòng khám — bắt buộc kèm version hiện có (optimistic locking)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: updateClinicProfileRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(clinicProfileSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

const uploadLogoBody = {
  content: {
    'multipart/form-data': {
      schema: z.object({
        file: z.string().openapi({ format: 'binary', description: 'Ảnh JPG hoặc PNG' }),
        version: z.coerce.number().int().positive(),
      }),
    },
  },
};

registry.registerPath({
  method: 'post',
  path: '/api/v1/clinic-profile/logo',
  tags: ['clinic'],
  summary: 'Upload/thay logo chính (khuyến nghị 220×110px) — chỉ JPG/PNG (kiểm magic byte), tối đa 2MB, kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: { body: uploadLogoBody },
  responses: {
    200: jsonResponse('Upload thành công, trả hồ sơ kèm logoUrl mới', envelope(clinicProfileSchema)),
    400: errorResponse('Sai định dạng ảnh (CLINIC_INVALID_LOGO) hoặc quá 2MB'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/clinic-profile/print-logo',
  tags: ['clinic'],
  summary: 'Upload/thay logo dùng cho mẫu in (khuyến nghị 110×110px) — chỉ JPG/PNG (kiểm magic byte), tối đa 2MB, kèm version hiện có',
  security: [{ bearerAuth: [] }],
  request: { body: uploadLogoBody },
  responses: {
    200: jsonResponse('Upload thành công, trả hồ sơ kèm printLogoUrl mới', envelope(clinicProfileSchema)),
    400: errorResponse('Sai định dạng ảnh (CLINIC_INVALID_LOGO) hoặc quá 2MB'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

const referenceCatalogCategoryParams = z.object({ category: referenceCatalogCategorySchema });
const referenceCatalogListQuery = z.object({ includeInactive: z.enum(['true', 'false']).optional() });
const referenceCatalogIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/reference-catalog/{category}',
  tags: ['reference-catalog'],
  summary: 'Danh mục dùng chung theo loại (Dân tộc/Quốc tịch/Nguồn khách hàng/Loại khám) — includeInactive=true để xem cả mục đã ẩn (màn hình quản lý)',
  security: [{ bearerAuth: [] }],
  request: { params: referenceCatalogCategoryParams, query: referenceCatalogListQuery },
  responses: {
    200: jsonResponse('Thành công', envelope(listReferenceCatalogResponseSchema)),
    400: errorResponse('category không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền reference_catalog.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/reference-catalog',
  tags: ['reference-catalog'],
  summary: 'Thêm mục mới vào danh mục dùng chung',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createReferenceCatalogRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(referenceCatalogItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền reference_catalog.manage'),
    409: errorResponse('Trùng mã (code) trong cùng danh mục'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/reference-catalog/{id}',
  tags: ['reference-catalog'],
  summary: 'Sửa một mục trong danh mục dùng chung',
  security: [{ bearerAuth: [] }],
  request: {
    params: referenceCatalogIdParams,
    body: { content: { 'application/json': { schema: updateReferenceCatalogRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(referenceCatalogItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền reference_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Trùng mã (code) với mục khác trong cùng danh mục, hoặc mục vừa được người khác cập nhật (version lệch)'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/reference-catalog/{id}',
  tags: ['reference-catalog'],
  summary: 'Ẩn một mục (soft — role DB không có quyền DELETE thật) — kèm query version (khoá lạc quan)',
  security: [{ bearerAuth: [] }],
  request: { params: referenceCatalogIdParams, query: referenceCatalogVersionQuerySchema },
  responses: {
    200: jsonResponse('Đã ẩn', envelope(referenceCatalogItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền reference_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Mục vừa được người khác cập nhật (version lệch)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/reference-catalog/{id}/reactivate',
  tags: ['reference-catalog'],
  summary: 'Khôi phục một mục đã ẩn — kèm query version (khoá lạc quan)',
  security: [{ bearerAuth: [] }],
  request: { params: referenceCatalogIdParams, query: referenceCatalogVersionQuerySchema },
  responses: {
    200: jsonResponse('Đã khôi phục', envelope(referenceCatalogItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền reference_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('Mục vừa được người khác cập nhật (version lệch)'),
  },
});

// Danh mục "Dị nguyên" (docs/DECISIONS.md #069) — cùng khuôn reference-catalog ở trên, khác ở
// chỗ mã (`code`) luôn tự sinh, request tạo/sửa KHÔNG có field này.
const allergenListQuery = z.object({ includeInactive: z.enum(['true', 'false']).optional() });
const allergenIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/allergen-groups',
  tags: ['allergen'],
  summary: 'Danh sách Nhóm dị nguyên — includeInactive=true để xem cả nhóm đã ẩn (màn hình quản lý)',
  security: [{ bearerAuth: [] }],
  request: { query: allergenListQuery },
  responses: {
    200: jsonResponse('Thành công', envelope(listAllergenGroupsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/allergen-groups',
  tags: ['allergen'],
  summary: 'Thêm Nhóm dị nguyên mới (mã tự sinh)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createAllergenGroupRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(allergenGroupSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    409: errorResponse('Trùng mã tự sinh (hiếm gặp, đã retry hết lượt)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/allergen-groups/{id}',
  tags: ['allergen'],
  summary: 'Sửa một Nhóm dị nguyên',
  security: [{ bearerAuth: [] }],
  request: { params: allergenIdParams, body: { content: { 'application/json': { schema: updateAllergenGroupRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(allergenGroupSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/allergen-groups/{id}',
  tags: ['allergen'],
  summary: 'Ẩn một Nhóm dị nguyên (soft — role DB không có quyền DELETE thật)',
  security: [{ bearerAuth: [] }],
  request: { params: allergenIdParams },
  responses: {
    200: jsonResponse('Đã ẩn', envelope(allergenGroupSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/allergen-groups/{id}/reactivate',
  tags: ['allergen'],
  summary: 'Khôi phục một Nhóm dị nguyên đã ẩn',
  security: [{ bearerAuth: [] }],
  request: { params: allergenIdParams },
  responses: {
    200: jsonResponse('Đã khôi phục', envelope(allergenGroupSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/allergens',
  tags: ['allergen'],
  summary: 'Danh sách TẤT CẢ Dị nguyên (kèm allergenGroupName) — web tự lọc theo nhóm ở client',
  security: [{ bearerAuth: [] }],
  request: { query: allergenListQuery },
  responses: {
    200: jsonResponse('Thành công', envelope(listAllergensResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/allergens',
  tags: ['allergen'],
  summary: 'Thêm Dị nguyên mới thuộc 1 Nhóm dị nguyên (mã tự sinh)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createAllergenRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(allergenItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    409: errorResponse('Trùng mã tự sinh (hiếm gặp, đã retry hết lượt)'),
    422: errorResponse('allergenGroupId không tồn tại'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/allergens/{id}',
  tags: ['allergen'],
  summary: 'Sửa một Dị nguyên',
  security: [{ bearerAuth: [] }],
  request: { params: allergenIdParams, body: { content: { 'application/json': { schema: updateAllergenRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(allergenItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
    422: errorResponse('allergenGroupId không tồn tại'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/allergens/{id}',
  tags: ['allergen'],
  summary: 'Ẩn một Dị nguyên (soft — role DB không có quyền DELETE thật)',
  security: [{ bearerAuth: [] }],
  request: { params: allergenIdParams },
  responses: {
    200: jsonResponse('Đã ẩn', envelope(allergenItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/allergens/{id}/reactivate',
  tags: ['allergen'],
  summary: 'Khôi phục một Dị nguyên đã ẩn',
  security: [{ bearerAuth: [] }],
  request: { params: allergenIdParams },
  responses: {
    200: jsonResponse('Đã khôi phục', envelope(allergenItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền allergen_catalog.manage'),
    404: errorResponse('Không tìm thấy'),
  },
});

const listWardsQueryParams = z.object({ provinceCode: z.string().min(1).optional() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/geo/provinces',
  tags: ['geo'],
  summary: 'Danh mục Tỉnh/Thành phố toàn hệ thống (read-only, theo mã Bộ Nội vụ)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listProvincesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/geo/wards',
  tags: ['geo'],
  summary: 'Danh mục Phường/Xã — có provinceCode: cascading theo Tỉnh; bỏ trống: toàn bộ (~3321 dòng, dựng bảng tra code→tên)',
  security: [{ bearerAuth: [] }],
  request: { query: listWardsQueryParams },
  responses: {
    200: jsonResponse('Thành công', envelope(listWardsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/icd10/chapters',
  tags: ['icd10'],
  summary: 'Danh mục Chương ICD-10 (S3-01, mở khoá một phần — hiện chỉ có Chương I)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listIcd10ChaptersResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/icd10/groups',
  tags: ['icd10'],
  summary: 'Danh mục Nhóm bệnh ICD-10 thuộc 1 Chương (cascade cột 2, kèm Khối làm tiêu đề phụ)',
  security: [{ bearerAuth: [] }],
  request: { query: listIcd10GroupsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listIcd10GroupsResponseSchema)),
    400: errorResponse('Thiếu chapterCode'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/icd10/codes',
  tags: ['icd10'],
  summary: 'Bảng mã ICD-10 chi tiết thuộc 1 Nhóm (cascade cột 3, gồm cả dòng cấp Nhóm)',
  security: [{ bearerAuth: [] }],
  request: { query: listIcd10CodesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listIcd10CodesResponseSchema)),
    400: errorResponse('Thiếu groupCode'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/icd10/long-term-diseases',
  tags: ['icd10'],
  summary: 'Bệnh được kê đơn trên 30 ngày (Phụ lục VII, Thông tư 26/2025) — chỉ đọc',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(longTermDiseaseListResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/icd10',
  tags: ['icd10'],
  summary: 'Tìm ICD-10 theo mã (prefix) hoặc tên tiếng Việt không dấu — bỏ qua cascade, tối đa 30 kết quả',
  security: [{ bearerAuth: [] }],
  request: { query: searchIcd10QuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(searchIcd10ResponseSchema)),
    400: errorResponse('Thiếu q'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/audit-log',
  tags: ['audit'],
  summary: '"Nhật ký hoạt động" (S5-05, ADM-03) — lọc theo bệnh nhân (gồm cả lượt khám của bệnh nhân đó), theo người dùng, theo khoảng ngày',
  security: [{ bearerAuth: [] }],
  request: { query: listAuditLogQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listAuditLogResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền audit_log.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/doctor-availability/today',
  tags: ['clinic'],
  summary: '"Tạm nghỉ / Đóng ca" — board điều phối hôm nay (chỉ liệt kê bác sĩ BREAK/ENDED; không có = ACTIVE ngầm định)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(doctorAvailabilityBoardResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/doctor-availability/policy',
  tags: ['clinic'],
  summary: '"Tạm nghỉ / Đóng ca" — 2 công tắc cấu hình, chiếu tối thiểu tự-phục vụ (không cần clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(doctorAvailabilityPolicySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

const doctorAvailabilityParams = z.object({ doctorId: z.string().uuid() });

registry.registerPath({
  method: 'put',
  path: '/api/v1/doctor-availability/{doctorId}',
  tags: ['clinic'],
  summary: '"Tạm nghỉ / Đóng ca" — bác sĩ tự đổi trạng thái cho chính mình, hoặc lễ tân/clinic_admin đổi hộ (cần bật cấu hình tương ứng)',
  security: [{ bearerAuth: [] }],
  request: { params: doctorAvailabilityParams, body: { content: { 'application/json': { schema: setDoctorAvailabilityRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(doctorAvailabilitySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền doctor_availability.update, hoặc cấu hình chặn (DOCTOR_AVAILABILITY_RECEPTION_DISABLED/DOCTOR_AVAILABILITY_EMERGENCY_DISABLED)'),
    404: errorResponse('Không tìm thấy (bác sĩ khác scope personal, hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/doctor-availability/{doctorId}/shift-summary',
  tags: ['clinic'],
  summary: 'Popup xác nhận "Đóng ca hôm nay" — tổng hợp ca khám trong ngày (cả ngày hôm nay, không riêng phiên ACTIVE hiện tại)',
  security: [{ bearerAuth: [] }],
  request: { params: doctorAvailabilityParams, query: shiftSummaryQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(doctorShiftSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền doctor_availability.update'),
    404: errorResponse('Không tìm thấy (bác sĩ khác scope personal, hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/doctor-availability/me/closing-state',
  tags: ['clinic'],
  summary: 'Thanh đỉnh của bác sĩ: các ngày trước chưa đóng ca (chặn khám) + giờ nhắc đóng ca hôm nay theo ca đã xếp (mockup 28/10/2026)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(doctorClosingStateSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền doctor_availability.update'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/doctor-availability/pending-closures',
  tags: ['clinic'],
  summary: 'Dải nhắc của lễ tân/quản trị: bác sĩ ở chi nhánh đang làm việc còn ngày chưa đóng ca',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(doctorPendingClosuresBoardSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền doctor_availability.update'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/doctor-availability/{doctorId}/close-pending',
  tags: ['clinic'],
  summary: '"Đóng ca ngày trước" — đóng TẤT CẢ ngày bác sĩ còn chưa đóng (máy chủ tự tính lại), trả lượt dở của ngày cũ về hàng chờ chung Khoa; luôn được phép, lễ tân/quản trị đóng hộ được',
  security: [{ bearerAuth: [] }],
  request: { params: doctorAvailabilityParams, body: { content: { 'application/json': { schema: closePendingRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(closePendingResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền doctor_availability.update'),
    404: errorResponse('Không tìm thấy (bác sĩ khác scope personal)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/work-shift-assignments',
  tags: ['work-shift-assignment'],
  summary: '"Đăng ký ca làm việc" (Giai đoạn 2 của #101) — scope personal chỉ thấy của chính mình, scope global (mặc định clinic_admin) xem toàn bộ/lọc theo userId',
  security: [{ bearerAuth: [] }],
  request: { query: listWorkShiftAssignmentsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listWorkShiftAssignmentsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/work-shift-assignments/business-hours',
  tags: ['work-shift-assignment'],
  summary: '"Lịch làm việc của tôi" — giờ làm việc theo tuần, tự-phục vụ, mọi user đã đăng nhập đọc được (không cần appointment.read/clinic_config.read)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(workShiftAssignmentBusinessHoursResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/work-shift-assignments/month-lock-status',
  tags: ['work-shift-assignment'],
  summary: '"Khoá bảng ca" theo tháng — chiếu tối thiểu tự-phục vụ, mọi user đã đăng nhập đọc được (không cần work_shift_assignment.read)',
  security: [{ bearerAuth: [] }],
  request: { query: workShiftAssignmentMonthLockStatusQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(workShiftAssignmentMonthLockStatusResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments',
  tags: ['work-shift-assignment'],
  summary: 'Đăng ký 1 ca làm việc cho 1 ngày — scope personal luôn tạo cho chính mình (bỏ qua userId gửi lên nếu có), scope global tạo hộ được qua userId',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createWorkShiftAssignmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(workShiftAssignmentItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.create'),
    409: errorResponse('Đã đăng ký đúng ca này cho ngày đã chọn (WORK_SHIFT_ASSIGNMENT_DUPLICATE), hoặc tháng đã khoá (WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments/bulk',
  tags: ['work-shift-assignment'],
  summary: '"Áp dụng cho các ngày đã chọn" — đăng ký cùng 1 ca cho nhiều ngày một lúc, bỏ qua (không lỗi) ngày đã đăng ký sẵn',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: bulkCreateWorkShiftAssignmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(workShiftAssignmentBulkResultSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.create'),
    409: errorResponse('Có ngày rơi vào tháng đã khoá (WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments/copy',
  tags: ['work-shift-assignment'],
  summary: '"Sao chép tuần/tháng trước" — chỉ điền vào ngày còn trống ở đích, bỏ qua ngày đã có sẵn (không ghi đè)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: copyWorkShiftAssignmentsRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(workShiftAssignmentBulkResultSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.create'),
    409: errorResponse('Có ngày đích rơi vào tháng đã khoá (WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments/import/preview',
  tags: ['work-shift-assignment'],
  summary: 'Nhập Excel "Lịch làm việc nhân viên" — bước 1: đọc + đối chiếu file, KHÔNG ghi gì (chỉ scope global)',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({ file: z.string().openapi({ format: 'binary' }), month: workShiftAssignmentMonthSchema }),
        },
      },
    },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(importWorkShiftAssignmentsPreviewResponseSchema)),
    400: errorResponse('Thiếu file Excel'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.create, hoặc không phải scope global'),
  },
});

// "Quản lý mẫu in" (docs/DECISIONS.md #211).
const printTemplateIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/print-templates',
  tags: ['print-template'],
  summary: 'Quản lý mẫu in — mọi bản mẫu của phòng khám (chứng từ chưa lưu gì trả bản dựng sẵn id=null)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listPrintTemplatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/print-templates/resolved',
  tags: ['print-template'],
  summary: 'Bản mẫu in MẶC ĐỊNH đang áp dụng của từng chứng từ — tự-phục vụ, mọi nhân viên đã đăng nhập đọc được',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listResolvedPrintTemplatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/print-templates',
  tags: ['print-template'],
  summary: 'Thêm bản mẫu in cho 1 chứng từ + khổ giấy (mỗi chứng từ chỉ 1 bản/khổ)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createPrintTemplateRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(printTemplateSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    409: errorResponse('Đã có bản mẫu cho khổ giấy này (PRINT_TEMPLATE_DUPLICATE_PAPER)'),
    422: errorResponse('Khổ giấy không dùng được cho chứng từ này (PRINT_TEMPLATE_PAPER_NOT_ALLOWED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/print-templates/quick-setup',
  tags: ['print-template'],
  summary: '"Thiết lập nhanh" — khai khổ giấy + đầu trang một lần, áp cho nhiều chứng từ và đặt làm mặc định',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: printQuickSetupRequestSchema } } } },
  responses: {
    200: jsonResponse('Áp dụng thành công', envelope(printQuickSetupResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/print-templates/{id}',
  tags: ['print-template'],
  summary: 'Sửa bản mẫu in (tên/cấu hình/đặt làm mặc định), bắt buộc kèm version',
  security: [{ bearerAuth: [] }],
  request: { params: printTemplateIdParams, body: { content: { 'application/json': { schema: updatePrintTemplateRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(printTemplateSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/print-templates/{id}',
  tags: ['print-template'],
  summary: 'Xoá bản mẫu in (không xoá được bản mặc định khi còn bản khác)',
  security: [{ bearerAuth: [] }],
  request: { params: printTemplateIdParams, body: { content: { 'application/json': { schema: deletePrintTemplateRequestSchema } } } },
  responses: {
    200: jsonResponse('Xoá thành công', envelope(z.object({ id: z.string().uuid() }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinic_config.update'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp hoặc đang là bản mặc định'),
  },
});

// Nhập Excel "Thuốc & Vật tư" (#210) — `import-template`/`export` (binary qua @Res()) KHÔNG đăng ký, web tải bằng `downloadFile()`.
registry.registerPath({
  method: 'post',
  path: '/api/v1/drugs/import/preview',
  tags: ['drug'],
  summary: 'Nhập Excel "Thuốc & Vật tư" — bước 1: đọc + đối chiếu file, KHÔNG ghi gì (hợp lệ/đã có sẵn/lỗi/danh mục sẽ tạo mới)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }) }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(drugImportPreviewResponseSchema)),
    400: errorResponse('Thiếu file / file không đúng mẫu / quá 2.000 mặt hàng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.create'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/drugs/import/commit',
  tags: ['drug'],
  summary: 'Nhập Excel "Thuốc & Vật tư" — bước 2: đọc lại đúng file đã xem trước rồi ghi mặt hàng hợp lệ + danh mục mới trong MỘT transaction',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }) }) } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(drugImportCommitResponseSchema)),
    400: errorResponse('Thiếu file / file không đúng mẫu / quá 2.000 mặt hàng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền drug.create'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments/import/commit',
  tags: ['work-shift-assignment'],
  summary: 'Nhập Excel "Lịch làm việc nhân viên" — bước 2: đọc lại đúng file đã preview rồi ghi các dòng hợp lệ (chỉ scope global)',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({ file: z.string().openapi({ format: 'binary' }), month: workShiftAssignmentMonthSchema }),
        },
      },
    },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(importWorkShiftAssignmentsCommitResponseSchema)),
    400: errorResponse('Thiếu file Excel'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.create, hoặc không phải scope global'),
    409: errorResponse('Tháng đã khoá (WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED)'),
  },
});

const workShiftAssignmentIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'delete',
  path: '/api/v1/work-shift-assignments/{id}',
  tags: ['work-shift-assignment'],
  summary: 'Xoá ca đã đăng ký — scope personal chỉ xoá được của chính mình TRONG ĐÚNG NGÀY đăng ký, scope global xoá tự do',
  security: [{ bearerAuth: [] }],
  request: {
    params: workShiftAssignmentIdParams,
    body: { content: { 'application/json': { schema: deleteWorkShiftAssignmentRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Xoá thành công', envelope(z.object({ success: z.boolean() }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.delete'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
    409: errorResponse(
      'version không khớp (CONCURRENT_MODIFICATION), đã khoá — ngoài ngày đăng ký (WORK_SHIFT_ASSIGNMENT_LOCKED), hoặc tháng đã khoá (WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED)',
    ),
  },
});

// ---------------- cashier-shift ("Chốt ca", ngoài kế hoạch, mockup duyệt 2026-09-03) ----------------

const cashierShiftIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/cashier-shifts/current',
  tags: ['cashier-shift'],
  summary: 'Ca đang OPEN (nếu có) + gợi ý vốn đầu ca cho lần Mở ca tiếp theo (ca CLOSED gần nhất toàn tenant)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(currentCashierShiftResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cashier-shifts/open',
  tags: ['cashier-shift'],
  summary: 'Mở ca — chặn nếu đang có ca khác chưa chốt (v1 chỉ 1 két dùng chung toàn tenant)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: openCashierShiftRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftDetailSchema)),
    400: errorResponse('Có chênh lệch với vốn ca trước để lại mà thiếu lý do (CASHIER_SHIFT_DISCREPANCY_REASON_REQUIRED)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.create'),
    409: errorResponse('Đang có ca khác chưa chốt (CASHIER_SHIFT_ALREADY_OPEN)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cashier-shifts',
  tags: ['cashier-shift'],
  summary: '"Danh sách phiếu chốt ca" (Quản lý/Kế toán) — chỉ scope global, lọc theo khoảng ngày/thu ngân/trạng thái chênh lệch',
  security: [{ bearerAuth: [] }],
  request: { query: listCashierShiftsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listCashierShiftsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.read, hoặc chỉ scope personal (không xem được danh sách)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cashier-shifts/{id}/summary',
  tags: ['cashier-shift'],
  summary: '"Tổng kết hệ thống" (bước 1 wizard Chốt ca) — tính SỐNG từ payment trong khoảng [openedAt, đóng ca hoặc hiện tại)',
  security: [{ bearerAuth: [] }],
  request: { params: cashierShiftIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cashier-shifts/{id}/invoice-payments',
  tags: ['cashier-shift'],
  summary: '"Phiếu trong ca của tôi" — từng sự kiện thu/hoàn tiền khám của ca, cùng nguồn payment với Tổng kết hệ thống (đúng cả hoàn một phần, thu/hoàn khác ngày tiếp nhận)',
  security: [{ bearerAuth: [] }],
  request: { params: cashierShiftIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftInvoicePaymentsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.read'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ca của người khác với scope personal)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cashier-shifts/{id}',
  tags: ['cashier-shift'],
  summary: 'Chi tiết 1 phiếu chốt ca',
  security: [{ bearerAuth: [] }],
  request: { params: cashierShiftIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.read'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài scope personal)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cashier-shifts/{id}/close',
  tags: ['cashier-shift'],
  summary: 'Chốt ca — tự tính "Tổng kết hệ thống" tại thời điểm chốt, bắt buộc lý do nếu có chênh lệch',
  security: [{ bearerAuth: [] }],
  request: {
    params: cashierShiftIdParams,
    body: { content: { 'application/json': { schema: closeCashierShiftRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftDetailSchema)),
    400: errorResponse('Có chênh lệch mà thiếu lý do (CASHIER_SHIFT_DISCREPANCY_REASON_REQUIRED)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.create'),
    404: errorResponse('Không tìm thấy, hoặc scope personal mà không phải người đã mở ca này'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc ca không còn OPEN (CASHIER_SHIFT_NOT_OPEN)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cashier-shifts/{id}/resync-preview',
  tags: ['cashier-shift'],
  summary: 'Quản lý xem trước "Tính toán lại" số hệ thống (đọc-only, chưa lưu) — dùng lại đúng hàm tính của bước 1 wizard',
  security: [{ bearerAuth: [] }],
  request: { params: cashierShiftIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.manage'),
    404: errorResponse('Không tìm thấy'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cashier-shifts/{id}/resolve-discrepancy',
  tags: ['cashier-shift'],
  summary: 'Xử lý chênh lệch (Quản lý) — trừ lương/ghi thu nhập khác/bỏ qua',
  security: [{ bearerAuth: [] }],
  request: {
    params: cashierShiftIdParams,
    body: { content: { 'application/json': { schema: resolveCashierShiftDiscrepancyRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc ca chưa chốt (CASHIER_SHIFT_NOT_CLOSED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cashier-shifts/{id}/approve',
  tags: ['cashier-shift'],
  summary: 'Duyệt phiếu (Quản lý) — "Đã kiểm tra / Duyệt phiếu"',
  security: [{ bearerAuth: [] }],
  request: {
    params: cashierShiftIdParams,
    body: { content: { 'application/json': { schema: approveCashierShiftRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc ca không ở trạng thái CLOSED (CASHIER_SHIFT_NOT_CLOSED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cashier-shifts/{id}/edit',
  tags: ['cashier-shift'],
  summary: '"Mở khoá để sửa" (Quản lý) — sửa số liệu người nhập + "Tính toán lại" số hệ thống, bắt buộc lý do, ghi audit before/after',
  security: [{ bearerAuth: [] }],
  request: {
    params: cashierShiftIdParams,
    body: { content: { 'application/json': { schema: editCashierShiftRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(cashierShiftDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cashier_shift.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc ca chưa chốt (CASHIER_SHIFT_NOT_CLOSED)'),
  },
});

// ---------------- cash-book ("Thu chi tại quầy" GĐ1, mockup duyệt 2026-09-05) ----------------

const cashAccountIdParams = z.object({ id: z.string().uuid() });
const cashVoucherIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-accounts',
  tags: ['cash-book'],
  summary: 'Danh sách Quỹ (tiền mặt/ngân hàng) — form lập phiếu thu/chi cần; mặc định chỉ quỹ của chi nhánh đang làm việc, allBranches=true liệt kê mọi chi nhánh được gán (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { query: listCashAccountsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listCashAccountsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_account.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-accounts',
  tags: ['cash-book'],
  summary: 'Thêm Quỹ mới — quỹ ngân hàng bắt buộc số tài khoản',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createCashAccountRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashAccountSchema)),
    400: errorResponse('Thiếu số tài khoản với quỹ ngân hàng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_account.manage'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/cash-accounts/{id}',
  tags: ['cash-book'],
  summary: 'Sửa Quỹ — đổi tên/số tài khoản/mặc định/ẩn-hiện, không đổi loại quỹ',
  security: [{ bearerAuth: [] }],
  request: { params: cashAccountIdParams, body: { content: { 'application/json': { schema: updateCashAccountRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashAccountSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_account.manage'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-vouchers',
  tags: ['cash-book'],
  summary: 'Danh sách Phiếu thu/chi — lọc theo khoảng ngày/loại/trạng thái/ca, kèm tổng kết',
  security: [{ bearerAuth: [] }],
  request: { query: listCashVouchersQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listCashVouchersResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-vouchers/{id}',
  tags: ['cash-book'],
  summary: 'Chi tiết 1 phiếu thu/chi — phiếu đã huỷ vẫn xem được (voided=true)',
  security: [{ bearerAuth: [] }],
  request: { params: cashVoucherIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(cashVoucherSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-vouchers',
  tags: ['cash-book'],
  summary: 'Lập phiếu thu/chi — status POSTED hoặc PENDING_APPROVAL theo công tắc "Phiếu chi phải được duyệt"',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createCashVoucherRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashVoucherSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.create'),
    404: errorResponse('Quỹ tham chiếu không tồn tại'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/cash-vouchers/{id}',
  tags: ['cash-book'],
  summary: 'Sửa phiếu — chỉ khi chưa duyệt/chưa huỷ và ca gắn với phiếu (nếu có) chưa chốt',
  security: [{ bearerAuth: [] }],
  request: { params: cashVoucherIdParams, body: { content: { 'application/json': { schema: updateCashVoucherRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashVoucherSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.update, hoặc scope personal mà không phải người lập phiếu'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc phiếu không còn sửa được (CASH_VOUCHER_NOT_EDITABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-vouchers/{id}/void',
  tags: ['cash-book'],
  summary: 'Huỷ phiếu (soft-delete) — lý do bắt buộc',
  security: [{ bearerAuth: [] }],
  request: { params: cashVoucherIdParams, body: { content: { 'application/json': { schema: voidCashVoucherRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashVoucherSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.update, hoặc scope personal mà không phải người lập phiếu'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc phiếu không còn sửa được (CASH_VOUCHER_NOT_EDITABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-vouchers/{id}/approve',
  tags: ['cash-book'],
  summary: 'Duyệt phiếu chi đang chờ duyệt',
  security: [{ bearerAuth: [] }],
  request: { params: cashVoucherIdParams, body: { content: { 'application/json': { schema: approveCashVoucherRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashVoucherSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc phiếu không ở trạng thái chờ duyệt (CASH_VOUCHER_NOT_PENDING_APPROVAL)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-vouchers/{id}/reject',
  tags: ['cash-book'],
  summary: 'Từ chối phiếu chi đang chờ duyệt — lý do bắt buộc',
  security: [{ bearerAuth: [] }],
  request: { params: cashVoucherIdParams, body: { content: { 'application/json': { schema: rejectCashVoucherRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(cashVoucherSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), hoặc phiếu không ở trạng thái chờ duyệt (CASH_VOUCHER_NOT_PENDING_APPROVAL)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-vouchers/{id}/print',
  tags: ['cash-book'],
  summary: 'Đánh dấu đã in (ghi printedAt lần đầu, gọi lại không đổi)',
  security: [{ bearerAuth: [] }],
  request: { params: cashVoucherIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(cashVoucherSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.read, hoặc scope personal mà không phải người lập phiếu'),
    404: errorResponse('Không tìm thấy'),
  },
});

// "Sổ quỹ & Thu chi" Giai đoạn 2 — Sổ quỹ + Báo cáo dòng tiền. `/cash-flow-report/export` (Excel,
// binary qua @Res()) KHÔNG đăng ký ở đây — cùng lý do `/work-shift-assignments/export` không có
// trong file này: web tải bằng `downloadFile()` (fetch thô), không qua client sinh từ OpenAPI.
registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-book/ledger',
  tags: ['cash-book'],
  summary: 'Sổ quỹ — chứng từ + số dư luỹ kế của 1 quỹ (payment lượt khám + cash_voucher)',
  security: [{ bearerAuth: [] }],
  request: { query: getCashBookLedgerQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(cashBookLedgerResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.read'),
    404: errorResponse('Không tìm thấy quỹ (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-book/ledger/accounts',
  tags: ['cash-book'],
  summary: 'Các quỹ chọn được ở Sổ quỹ — chi nhánh đang làm, hoặc ?scope=all = mọi chi nhánh (cần company_report.read)',
  security: [{ bearerAuth: [] }],
  request: { query: cashBookLedgerAccountsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listCashAccountsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.read, hoặc scope=all mà thiếu company_report.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-book/cash-flow-report',
  tags: ['cash-book'],
  summary: 'Báo cáo dòng tiền — tổng thu/chi/tồn quỹ toàn phòng khám, loại trừ Chuyển quỹ khỏi tổng',
  security: [{ bearerAuth: [] }],
  request: { query: cashFlowReportQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(cashFlowReportResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền cash_voucher.report'),
  },
});

// "Ví tạm ứng" — module `patient-wallet`. Đường dẫn dùng query param (?patientId=) thay vì
// :patientId lồng trong path, xem comment `PatientWalletController`.
registry.registerPath({
  method: 'get',
  path: '/api/v1/wallet',
  tags: ['patient-wallet'],
  summary: 'Số dư ví tạm ứng của 1 bệnh nhân — null nếu chưa từng có ví',
  security: [{ bearerAuth: [] }],
  request: { query: getPatientWalletQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(patientWalletSchema.nullable())),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/wallet/transactions',
  tags: ['patient-wallet'],
  summary: 'Lịch sử giao dịch ví (nạp/cấn trừ/hoàn/tất toán/chuyển khi gộp hồ sơ) — cursor pagination, mới nhất trước',
  security: [{ bearerAuth: [] }],
  request: { query: listWalletTransactionsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listWalletTransactionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/wallet/activity',
  tags: ['patient-wallet'],
  summary: 'Lịch sử thao tác ví (nạp, trừ, hoàn, tất toán, mở lại, gộp hồ sơ) kèm người thực hiện — đọc từ nhật ký, cursor pagination, mới nhất trước',
  security: [{ bearerAuth: [] }],
  request: { query: listWalletActivityQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listWalletActivityResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/wallet/list',
  tags: ['patient-wallet'],
  summary: 'Trang "Ví tạm ứng" tổng hợp toàn phòng khám — KPI + danh sách, quyền riêng patient_wallet.settle',
  security: [{ bearerAuth: [] }],
  request: { query: listWalletsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listWalletsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_wallet.settle'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/wallet/topup',
  tags: ['patient-wallet'],
  summary: 'Nạp tạm ứng — tự tạo ví nếu bệnh nhân chưa từng có, sinh phiếu thu quỹ (cash_voucher) thật; ví đã tất toán chỉ nạp được khi gửi reopenClosed=true (mở lại ví)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: topUpWalletRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(topUpWalletResponseSchema)),
    400: errorResponse('Chưa có quỹ nào để nhận tiền'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_wallet.topup'),
    404: errorResponse('Không tìm thấy bệnh nhân'),
    409: errorResponse('Ví đã tất toán mà không gửi reopenClosed=true (WALLET_CLOSED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/wallet/settle',
  tags: ['patient-wallet'],
  summary: 'Tất toán — hoàn số dư còn lại (nếu có, sinh phiếu chi) rồi khoá ví, quyền riêng patient_wallet.settle',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: settleWalletRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(settleWalletResponseSchema)),
    400: errorResponse('Còn số dư mà thiếu phương thức hoàn tiền, hoặc chưa có quỹ nào để chi tiền'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền patient_wallet.settle'),
    404: errorResponse('Không tìm thấy ví của bệnh nhân này'),
    409: errorResponse('Ví đã khoá từ trước (WALLET_CLOSED)'),
  },
});

// ============ Kho Thuốc GĐ2 — "Phiếu nhập kho" / Tồn kho / Thẻ kho (docs/DECISIONS.md #146) ============
const stockReceiptIdParams = z.object({ id: z.string().uuid() });
const inventoryDrugIdParams = z.object({ drugId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/receipts',
  tags: ['inventory'],
  summary: 'Danh sách Phiếu nhập kho — cursor, lọc theo kho/loại phiếu/trạng thái/khoảng ngày',
  security: [{ bearerAuth: [] }],
  request: { query: listStockReceiptsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listStockReceiptsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/receipts/returnable-issue-lines',
  tags: ['inventory'],
  summary: 'Tìm phiếu xuất gốc cho phiếu nhập hoàn trả: các lô còn trả được của một kho, mới nhất trước',
  security: [{ bearerAuth: [] }],
  request: { query: listReturnableIssueLinesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listReturnableIssueLinesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.create'),
    404: errorResponse('Kho không tồn tại, thuộc chi nhánh khác hoặc ngoài Khoa của người dùng'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/receipts/{id}',
  tags: ['inventory'],
  summary: 'Chi tiết 1 phiếu nhập kho kèm dòng hàng — phiếu Từ chối/Đã huỷ vẫn xem được',
  security: [{ bearerAuth: [] }],
  request: { params: stockReceiptIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(stockReceiptDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/receipts',
  tags: ['inventory'],
  summary: 'Tạo phiếu nhập kho ở trạng thái Nháp — chưa đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createStockReceiptRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockReceiptDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.create'),
    404: errorResponse('Kho/Nhà cung cấp/Thuốc tham chiếu không tồn tại'),
    422: errorResponse('Thiếu Số lô cho thuốc quản lý theo lô, hoặc loại phiếu chưa hỗ trợ'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/inventory/receipts/{id}',
  tags: ['inventory'],
  summary: 'Sửa phiếu Nháp — thay toàn bộ dòng hàng + header',
  security: [{ bearerAuth: [] }],
  request: { params: stockReceiptIdParams, body: { content: { 'application/json': { schema: updateStockReceiptRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockReceiptDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.create'),
    404: errorResponse('Không tìm thấy, hoặc Kho/Nhà cung cấp/Thuốc tham chiếu không tồn tại'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_RECEIPT_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/receipts/{id}/approve',
  tags: ['inventory'],
  summary: 'Duyệt phiếu — cộng thật vào Thẻ kho/Tồn kho, cập nhật giá vốn theo lô/bình quân gia quyền',
  security: [{ bearerAuth: [] }],
  request: { params: stockReceiptIdParams, body: { content: { 'application/json': { schema: approveStockReceiptRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockReceiptDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_RECEIPT_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/receipts/{id}/reject',
  tags: ['inventory'],
  summary: 'Từ chối phiếu Nháp — lý do bắt buộc, không đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { params: stockReceiptIdParams, body: { content: { 'application/json': { schema: rejectStockReceiptRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockReceiptDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_RECEIPT_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/receipts/{id}/void',
  tags: ['inventory'],
  summary: 'Huỷ phiếu ĐÃ Duyệt — đảo ngược Thẻ kho/Tồn kho, lý do bắt buộc',
  security: [{ bearerAuth: [] }],
  request: { params: stockReceiptIdParams, body: { content: { 'application/json': { schema: voidStockReceiptRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockReceiptDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, phiếu chưa Duyệt, hoặc tồn đã bị dùng bớt (STOCK_RECEIPT_VOID_NOT_ALLOWED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/drugs/{drugId}/ledger',
  tags: ['inventory'],
  summary: 'Thẻ kho / Lịch sử giao dịch của 1 thuốc — sắp mới→cũ, kèm "Tồn sau" luỹ kế',
  security: [{ bearerAuth: [] }],
  request: { params: inventoryDrugIdParams, query: getDrugLedgerQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(getDrugLedgerResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/balances',
  tags: ['inventory'],
  summary: 'Tồn kho (view "Theo mặt hàng") — tổng hợp theo (thuốc, kho), gộp mọi lô',
  security: [{ bearerAuth: [] }],
  request: { query: listStockBalancesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listStockBalancesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/balances/on-hand-summary',
  tags: ['inventory'],
  summary: 'Kho Thuốc GĐ5 — tổng tồn TOÀN PHÒNG KHÁM (gộp mọi kho) cho một danh sách thuốc, dùng cho DrugPicker/PrescriptionPanel lúc kê đơn',
  security: [{ bearerAuth: [] }],
  request: { query: getStockOnHandSummaryQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(getStockOnHandSummaryResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/drugs/{drugId}/balances',
  tags: ['inventory'],
  summary: 'Tồn kho theo lô của 1 thuốc (panel chi tiết thuốc)',
  security: [{ bearerAuth: [] }],
  request: { params: inventoryDrugIdParams, query: getDrugBatchBalancesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(getDrugBatchBalancesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/expiry-warnings',
  tags: ['inventory'],
  summary: 'Cảnh báo hạn dùng — mọi lô sắp/đã hết hạn còn tồn, toàn phòng khám hoặc theo kho',
  security: [{ bearerAuth: [] }],
  request: { query: listStockExpiryWarningsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listStockExpiryWarningsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.read'),
  },
});

// ============ Kho Thuốc GĐ3 — "Phiếu xuất kho" / "Phát thuốc" (docs/DECISIONS.md #163) ============
const stockIssueIdParams = z.object({ id: z.string().uuid() });
const dispensePrescriptionIdParams = z.object({ prescriptionId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/issues',
  tags: ['inventory'],
  summary: 'Danh sách Phiếu xuất kho — cursor, lọc theo kho/trạng thái/khoảng ngày',
  security: [{ bearerAuth: [] }],
  request: { query: listStockIssuesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listStockIssuesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/prescriptions/{prescriptionId}/medication-guide',
  tags: ['inventory'],
  summary: 'Dữ liệu in "Phiếu hướng dẫn dùng thuốc" của một đơn đã ký (#351)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ prescriptionId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(medicationGuideSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.read'),
    404: errorResponse('Không tìm thấy (đơn chưa ký, không tồn tại, thuộc chi nhánh/tenant khác)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/issues/{id}/medicine-labels',
  tags: ['inventory'],
  summary: 'Dữ liệu in "Nhãn dán bì thuốc" của 1 phiếu xuất kho (số lượng THỰC PHÁT, gộp các lô cùng dòng đơn) — phiếu đã huỷ/chưa duyệt trả danh sách rỗng',
  security: [{ bearerAuth: [] }],
  request: { params: stockIssueIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(medicineLabelsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.read'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc chi nhánh/tenant khác hoặc ngoài Khoa/Phòng của người xem)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/issues/{id}',
  tags: ['inventory'],
  summary: 'Chi tiết 1 phiếu xuất kho kèm dòng hàng — phiếu Đã huỷ vẫn xem được',
  security: [{ bearerAuth: [] }],
  request: { params: stockIssueIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(stockIssueDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/issues',
  tags: ['inventory'],
  summary: 'Tạo phiếu xuất kho — 1 bước, trừ kho + sinh tiền vào hoá đơn NGAY',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createStockIssueRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockIssueDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.create'),
    400: errorResponse('Dữ liệu không hợp lệ, hoặc thuốc của đơn “N” không gửi kèm đợt và người nhận'),
    404: errorResponse('Kho/Đơn thuốc/Dòng kê đơn/Lô tham chiếu không tồn tại'),
    409: errorResponse('Đợt của đơn “N” đã phát, hoặc còn đợt trước chưa phát'),
    422: errorResponse('Phát vượt số lượng kê đơn (tính cả phần đã phát trước khi đính chính), thiếu tồn kho, lô đã hết hạn (STOCK_ISSUE_BATCH_EXPIRED), hàng OTC sai loại thuốc; đơn “N”: sai số lượng của đợt hoặc thiếu lý do phát ngoài ngày'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/issues/{id}/void',
  tags: ['inventory'],
  summary: 'Huỷ phiếu xuất (phát nhầm) — đảo ngược Thẻ kho/Tồn kho + xoá dòng hoá đơn liên quan, lý do bắt buộc',
  security: [{ bearerAuth: [] }],
  request: { params: stockIssueIdParams, body: { content: { 'application/json': { schema: voidStockIssueRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockIssueDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.create'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, phiếu không còn hiệu lực, hoặc hoá đơn liên quan đã thu tiền (STOCK_ISSUE_VOID_NOT_ALLOWED)'),
  },
});

// ============ Thuốc gây nghiện, hướng thần, tiền chất người bệnh nộp lại (docs/DECISIONS.md #356), theo chi nhánh đang làm việc. ============

const controlledReturnErrors = (permission: string) => ({ 401: errorResponse('Thiếu hoặc sai access token'), 403: errorResponse(`Không có quyền ${permission}`) });
const controlledReturnIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/controlled-returns',
  tags: ['inventory'],
  summary: 'Sổ thuốc nhận lại, mới nhất trước',
  security: [{ bearerAuth: [] }],
  request: { query: listControlledDrugReturnsQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(listControlledDrugReturnsResponseSchema)), ...controlledReturnErrors('controlled_drug_return.read') },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/controlled-returns/export',
  tags: ['inventory'],
  summary: 'Xuất sổ thuốc nhận lại ra Excel theo bộ lọc',
  security: [{ bearerAuth: [] }],
  request: { query: listControlledDrugReturnsQuerySchema },
  responses: { 200: vaccinePlanXlsx, ...controlledReturnErrors('controlled_drug_return.read') },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/controlled-returns/prescriptions',
  tags: ['inventory'],
  summary: 'Đơn đã cấp còn thuốc nộp lại được, lần cấp gần nhất trước (tối đa 50)',
  security: [{ bearerAuth: [] }],
  request: { query: listReturnablePrescriptionsQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(listReturnablePrescriptionsResponseSchema)), ...controlledReturnErrors('controlled_drug_return.create') },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/controlled-returns/prescriptions/{prescriptionId}',
  tags: ['inventory'],
  summary: 'Thuốc đã cấp theo đơn (gồm các bản trước đính chính), gộp theo lô, kèm số còn nộp lại được',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ prescriptionId: z.string().uuid() }) },
  responses: { 200: jsonResponse('Thành công', envelope(returnablePrescriptionDetailSchema)), 404: errorResponse('Không tìm thấy, hoặc của chi nhánh, công ty khác'), ...controlledReturnErrors('controlled_drug_return.create') },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/controlled-returns/{id}',
  tags: ['inventory'],
  summary: 'Biên bản nhận lại thuốc, có giấy tờ người nộp lại',
  security: [{ bearerAuth: [] }],
  request: { params: controlledReturnIdParams },
  responses: { 200: jsonResponse('Thành công', envelope(controlledDrugReturnDetailSchema)), 404: errorResponse('Không tìm thấy, hoặc của chi nhánh, công ty khác'), ...controlledReturnErrors('controlled_drug_return.read') },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/controlled-returns',
  tags: ['inventory'],
  summary: 'Nhận lại thuốc: để riêng chờ huỷ, không đổi tồn kho',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createControlledDrugReturnRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(controlledDrugReturnDetailSchema)), 400: errorResponse('Dữ liệu không hợp lệ, hoặc giờ giao nhận ở tương lai'), 404: errorResponse('Không tìm thấy, hoặc của chi nhánh, công ty khác'), 422: errorResponse('Nộp lại nhiều hơn số đã cấp (CONTROLLED_DRUG_RETURN_EXCEEDS_DISPENSED), thuốc không do phòng khám cấp theo đơn này, hoặc giờ giao nhận trước lần cấp đầu'), ...controlledReturnErrors('controlled_drug_return.create') },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/controlled-returns/{id}/destroy',
  tags: ['inventory'],
  summary: 'Ghi đã huỷ thuốc của một biên bản',
  security: [{ bearerAuth: [] }],
  request: { params: controlledReturnIdParams, body: { content: { 'application/json': { schema: destroyControlledDrugReturnRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(controlledDrugReturnDetailSchema)), 404: errorResponse('Không tìm thấy, hoặc của chi nhánh, công ty khác'), 409: errorResponse('Đã ghi huỷ (CONTROLLED_DRUG_RETURN_ALREADY_DESTROYED), hoặc version không khớp'), ...controlledReturnErrors('controlled_drug_return.destroy') },
});

// ============ Kho Thuốc GĐ4, "Phiếu xuất kho mở rộng" (docs/DECISIONS.md #170) — 3 loại Nháp→Duyệt
// lập tay (Xuất dùng nội bộ/Xuất trả NCC/Xuất huỷ), route riêng khỏi POST /issues (Phát thuốc). ============

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/issues/manual',
  tags: ['inventory'],
  summary: 'Tạo phiếu xuất kho mở rộng ở trạng thái Nháp (Xuất dùng nội bộ/Trả NCC/Xuất huỷ) — chưa đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createManualStockIssueRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockIssueDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.create'),
    404: errorResponse('Kho/Khoa-Phòng/Thuốc/Lô tham chiếu không tồn tại'),
    422: errorResponse('Thiếu lô cho thuốc quản lý theo lô, hoặc loại phiếu chưa hỗ trợ'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/inventory/issues/manual/{id}',
  tags: ['inventory'],
  summary: 'Sửa phiếu xuất kho mở rộng Nháp — thay toàn bộ dòng hàng + header',
  security: [{ bearerAuth: [] }],
  request: { params: stockIssueIdParams, body: { content: { 'application/json': { schema: updateManualStockIssueRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockIssueDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.create'),
    404: errorResponse('Không tìm thấy, hoặc Kho/Khoa-Phòng/Thuốc/Lô tham chiếu không tồn tại'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_ISSUE_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/issues/manual/{id}/approve',
  tags: ['inventory'],
  summary: 'Duyệt phiếu xuất kho mở rộng — đọc tồn kho SỐNG, chặn nếu thiếu, rồi trừ thật vào Thẻ kho/Tồn kho',
  security: [{ bearerAuth: [] }],
  request: { params: stockIssueIdParams, body: { content: { 'application/json': { schema: approveStockIssueRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockIssueDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_ISSUE_NOT_DRAFT)'),
    422: errorResponse('Không đủ tồn kho (STOCK_ISSUE_INSUFFICIENT_STOCK)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/issues/manual/{id}/reject',
  tags: ['inventory'],
  summary: 'Từ chối phiếu xuất kho mở rộng Nháp — lý do bắt buộc, không đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { params: stockIssueIdParams, body: { content: { 'application/json': { schema: rejectStockIssueRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockIssueDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_ISSUE_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/prescriptions/{prescriptionId}/dispense-status',
  tags: ['inventory'],
  summary: 'Trạng thái phát thuốc của 1 đơn — kê/đã phát/còn lại từng dòng + gợi ý lô FEFO',
  security: [{ bearerAuth: [] }],
  request: { params: dispensePrescriptionIdParams, query: getPrescriptionDispenseStatusQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(getPrescriptionDispenseStatusResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.read'),
    404: errorResponse('Không tìm thấy đơn thuốc, hoặc đơn chưa ký'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/dispense-queue',
  tags: ['inventory'],
  summary: 'Hàng đợi "Phát thuốc" — đơn đã ký còn thuốc chưa phát hết',
  security: [{ bearerAuth: [] }],
  request: { query: listDispenseQueueQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listDispenseQueueResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_issue.read'),
  },
});

// ============ Kho Thuốc GĐ4, phần "Kiểm kê" (docs/DECISIONS.md #170) ============
const stockCountIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/counts',
  tags: ['inventory'],
  summary: 'Danh sách Phiếu kiểm kê — cursor, lọc theo kho/trạng thái',
  security: [{ bearerAuth: [] }],
  request: { query: listStockCountsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listStockCountsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_count.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/counts/{id}',
  tags: ['inventory'],
  summary: 'Chi tiết 1 phiếu kiểm kê kèm dòng đếm — phiếu Từ chối vẫn xem được',
  security: [{ bearerAuth: [] }],
  request: { params: stockCountIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(stockCountDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_count.read'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài Khoa/Phòng quản lý)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/counts',
  tags: ['inventory'],
  summary: 'Tạo phiếu kiểm kê ở trạng thái Nháp — chưa đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createStockCountRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockCountDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_count.create'),
    404: errorResponse('Kho/Thuốc tham chiếu không tồn tại, hoặc kho ngoài Khoa/Phòng quản lý'),
    422: errorResponse('Thiếu Số lô cho thuốc quản lý theo lô chưa có lô nào'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/inventory/counts/{id}',
  tags: ['inventory'],
  summary: 'Sửa phiếu Nháp — thay toàn bộ dòng đếm + header',
  security: [{ bearerAuth: [] }],
  request: { params: stockCountIdParams, body: { content: { 'application/json': { schema: updateStockCountRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockCountDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_count.create'),
    404: errorResponse('Không tìm thấy, hoặc Kho/Thuốc tham chiếu không tồn tại'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_COUNT_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/counts/{id}/approve',
  tags: ['inventory'],
  summary: 'Duyệt phiếu — đọc lại tồn kho sống để tính dư/thiếu, tự sinh Phiếu nhập (dư)/Phiếu xuất (thiếu)',
  security: [{ bearerAuth: [] }],
  request: { params: stockCountIdParams, body: { content: { 'application/json': { schema: approveStockCountRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockCountDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_count.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_COUNT_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/counts/{id}/reject',
  tags: ['inventory'],
  summary: 'Từ chối phiếu Nháp — lý do bắt buộc, không đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { params: stockCountIdParams, body: { content: { 'application/json': { schema: rejectStockCountRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockCountDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_count.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_COUNT_NOT_DRAFT)'),
  },
});

// ============ Đơn đặt hàng NCC (docs/DECISIONS.md #298 giai đoạn 2) ============
const purchaseOrderIdParams = z.object({ id: z.string().uuid() });
const PO_BASE = '/api/v1/inventory/purchase-orders';
const poErrors = {
  401: errorResponse('Thiếu hoặc sai access token'),
  404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
  409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái đơn không cho phép (PURCHASE_ORDER_INVALID_STATE) hoặc chi nhánh không được đặt hàng riêng (BRANCH_PURCHASING_DISABLED)'),
};

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/requests/restock',
  tags: ['inventory'],
  summary: 'Tab "Hàng cần bổ sung": mặt hàng dưới mức tối thiểu của kho chính chi nhánh kèm phần phòng ban đang chờ và gợi ý số cần bổ sung',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(getStockRequestRestockResponseSchema)), 401: errorResponse('Thiếu hoặc sai access token'), 403: errorResponse('Không có quyền stock_request.create'), 409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)') },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinic-settings/purchase-order-settings',
  tags: ['clinic-settings'],
  summary: 'Ba công tắc Đơn đặt hàng NCC (tự-phục vụ, mọi nhân viên đăng nhập đọc được)',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(purchaseOrderSettingsSchema)), 401: errorResponse('Thiếu hoặc sai access token') },
});

registry.registerPath({
  method: 'get',
  path: PO_BASE,
  tags: ['inventory'],
  summary: 'Danh sách Đơn đặt hàng NCC — view mine (chi nhánh đang làm) / approval (đơn chờ tôi duyệt), cursor, lọc, dải đếm theo trạng thái',
  security: [{ bearerAuth: [] }],
  request: { query: listPurchaseOrdersQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(listPurchaseOrdersResponseSchema)), 401: poErrors[401], 403: errorResponse('Không có quyền purchase_order.read') },
});

registry.registerPath({
  method: 'get',
  path: PO_BASE + '/pending-counts',
  tags: ['inventory'],
  summary: 'Chấm số trên menu: đơn đang chờ tôi duyệt',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(getPurchaseOrderPendingCountsResponseSchema)), 401: poErrors[401], 403: errorResponse('Không có quyền purchase_order.read') },
});

registry.registerPath({
  method: 'get',
  path: PO_BASE + '/options',
  tags: ['inventory'],
  summary: 'Cờ cấu hình và chi nhánh hiện tại (được lập đơn không, cần chi nhánh chính duyệt không)',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(getPurchaseOrderOptionsResponseSchema)), 401: poErrors[401], 403: errorResponse('Không có quyền purchase_order.read') },
});

registry.registerPath({
  method: 'get',
  path: PO_BASE + '/{id}',
  tags: ['inventory'],
  summary: 'Chi tiết đơn đặt hàng NCC — dòng (đã nhận/còn thiếu), phiếu nhập liên kết',
  security: [{ bearerAuth: [] }],
  request: { params: purchaseOrderIdParams },
  responses: { 200: jsonResponse('Thành công', envelope(purchaseOrderDetailSchema)), 401: poErrors[401], 403: errorResponse('Không có quyền purchase_order.read'), 404: poErrors[404] },
});

registry.registerPath({
  method: 'post',
  path: PO_BASE,
  tags: ['inventory'],
  summary: 'Lập đơn đặt hàng NCC (lưu Nháp)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createPurchaseOrderRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(purchaseOrderDetailSchema)),
    401: poErrors[401],
    403: errorResponse('Không có quyền purchase_order.create'),
    404: poErrors[404],
    409: poErrors[409],
    422: errorResponse('Mặt hàng/đơn vị không hợp lệ hoặc dòng yêu cầu cấp hàng không còn chờ hàng về'),
  },
});

registry.registerPath({
  method: 'patch',
  path: PO_BASE + '/{id}',
  tags: ['inventory'],
  summary: 'Sửa đơn khi còn Nháp hoặc đã bị Từ chối (quay về Nháp) — thay toàn bộ dòng',
  security: [{ bearerAuth: [] }],
  request: { params: purchaseOrderIdParams, body: { content: { 'application/json': { schema: updatePurchaseOrderRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(purchaseOrderDetailSchema)), 401: poErrors[401], 403: errorResponse('Không có quyền purchase_order.create'), 404: poErrors[404], 409: poErrors[409] },
});

const poActions: { action: string; permission: string; summary: string; schema: z.ZodTypeAny }[] = [
  { action: 'submit', permission: 'create', summary: 'Gửi duyệt: Nháp → Chờ duyệt', schema: versionedPurchaseOrderRequestSchema },
  { action: 'approve', permission: 'approve', summary: 'Duyệt: Nháp (tự duyệt, đơn không cần chi nhánh chính duyệt) hoặc Chờ duyệt → Đã duyệt', schema: versionedPurchaseOrderRequestSchema },
  { action: 'reject', permission: 'approve', summary: 'Từ chối đơn đang Chờ duyệt (lý do bắt buộc)', schema: rejectPurchaseOrderRequestSchema },
  { action: 'order', permission: 'create', summary: 'Gửi nhà cung cấp: Đã duyệt → Đã đặt NCC', schema: versionedPurchaseOrderRequestSchema },
  { action: 'close', permission: 'create', summary: 'Đóng đơn khi nhà cung cấp không giao nữa (lý do bắt buộc)', schema: closePurchaseOrderRequestSchema },
  { action: 'cancel', permission: 'create', summary: 'Huỷ đơn (lý do bắt buộc) — chưa nhận hàng', schema: cancelPurchaseOrderRequestSchema },
];
for (const a of poActions) {
  registry.registerPath({
    method: 'post',
    path: PO_BASE + '/{id}/' + a.action,
    tags: ['inventory'],
    summary: a.summary,
    security: [{ bearerAuth: [] }],
    request: { params: purchaseOrderIdParams, body: { content: { 'application/json': { schema: a.schema } } } },
    responses: {
      200: jsonResponse('Thành công', envelope(purchaseOrderDetailSchema)),
      401: poErrors[401],
      403: errorResponse('Không có quyền purchase_order.' + a.permission + ' hoặc sai phía duyệt (PURCHASE_ORDER_APPROVER_BRANCH)'),
      404: poErrors[404],
      409: poErrors[409],
    },
  });
}

registry.registerPath({
  method: 'get',
  path: PO_BASE + '/export',
  tags: ['inventory'],
  summary: 'Xuất Excel danh sách đơn đặt hàng NCC theo bộ lọc',
  security: [{ bearerAuth: [] }],
  request: { query: listPurchaseOrdersQuerySchema },
  responses: { 200: { description: 'Tệp .xlsx' }, 401: poErrors[401], 403: errorResponse('Không có quyền purchase_order.read') },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/withdraw-requests/resolve',
  tags: ['inventory'],
  summary: 'Kho cấp xác nhận hoặc từ chối "Yêu cầu rút" của bên xin (dòng chờ hàng về gắn đơn NCC đã đặt)',
  security: [{ bearerAuth: [] }],
  request: { params: purchaseOrderIdParams, body: { content: { 'application/json': { schema: resolveStockRequestWithdrawRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)), 401: poErrors[401], 403: errorResponse('Không có quyền stock_request.approve'), 404: poErrors[404], 409: poErrors[409] },
});

// ============ Yêu cầu cấp hàng (docs/DECISIONS.md #298) ============
const stockRequestIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/requests',
  tags: ['inventory'],
  summary: 'Danh sách Phiếu yêu cầu cấp hàng — view mine (bên xin) / incoming (kho cấp), cursor, lọc, dải đếm theo trạng thái',
  security: [{ bearerAuth: [] }],
  request: { query: listStockRequestsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listStockRequestsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.read'),
    409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/requests/pending-counts',
  tags: ['inventory'],
  summary: 'Chấm số trên menu: phiếu chờ tiếp nhận + phiếu bên xin vừa cập nhật',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(getStockRequestPendingCountsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.read'),
    409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/requests/options',
  tags: ['inventory'],
  summary: 'Các kho được phép xin kèm kho cấp suy ra theo cấp',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(getStockRequestOptionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/requests/low-stock',
  tags: ['inventory'],
  summary: 'Mặt hàng dưới mức tồn tối thiểu của một kho (gợi ý số xin)',
  security: [{ bearerAuth: [] }],
  request: { query: getStockRequestLowStockQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(getStockRequestLowStockResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/requests/{id}',
  tags: ['inventory'],
  summary: 'Chi tiết phiếu yêu cầu cấp hàng — dòng, diễn biến, phiếu điều chuyển liên kết',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.read'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests',
  tags: ['inventory'],
  summary: 'Lập phiếu yêu cầu cấp hàng (submit=true gửi luôn, false lưu nháp); kho cấp do máy chủ suy ra theo cấp',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)'),
    422: errorResponse('Kho này không có kho cấp trên (STOCK_REQUEST_NO_SUPPLIER) hoặc mặt hàng không hợp lệ'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/inventory/requests/{id}',
  tags: ['inventory'],
  summary: 'Sửa tự do khi còn Nháp/Đã gửi — thay toàn bộ dòng',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: updateStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/submit',
  tags: ['inventory'],
  summary: 'Gửi bản nháp',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: versionedStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/cancel',
  tags: ['inventory'],
  summary: 'Huỷ phiếu khi kho cấp chưa tiếp nhận (lý do bắt buộc)',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: cancelStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/note',
  tags: ['inventory'],
  summary: 'Nhắn bổ sung / đổi mức khẩn / đổi ngày cần',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: updateStockRequestNoteRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/lines',
  tags: ['inventory'],
  summary: 'Thêm mặt hàng vào phiếu đã gửi/đã tiếp nhận mà chưa cấp dòng nào (kho cấp được báo)',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: addStockRequestLinesRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
    422: errorResponse('Mặt hàng đã nằm trên phiếu hoặc không hợp lệ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/withdraw-lines',
  tags: ['inventory'],
  summary: 'Rút dòng chưa có hàng (lý do bắt buộc)',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: withdrawStockRequestLinesRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.create'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/accept',
  tags: ['inventory'],
  summary: 'Kho cấp tiếp nhận phiếu',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: versionedStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.approve'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/reject',
  tags: ['inventory'],
  summary: 'Kho cấp từ chối cả phiếu (lý do bắt buộc)',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: rejectStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.approve'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/acknowledge-update',
  tags: ['inventory'],
  summary: 'Kho cấp bấm "Đã xem cập nhật"',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.approve'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('Công tắc "Dùng yêu cầu cấp hàng" đang tắt (STOCK_REQUEST_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/allocate',
  tags: ['inventory'],
  summary: '"Chuyển thành phiếu điều chuyển" / "Cấp tiếp": cấp số đã chọn thành một phiếu điều chuyển nháp và ghi quyết định phần còn thiếu (chờ hàng về / từ chối, lý do bắt buộc)',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: allocateStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockRequestDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.approve'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
    422: errorResponse('Số cấp vượt tồn (STOCK_REQUEST_INSUFFICIENT_STOCK) hoặc quyết định không hợp lệ (STOCK_REQUEST_ALLOCATION_INVALID)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/requests/{id}/escalate',
  tags: ['inventory'],
  summary: '"Xin phần thiếu" lên kho cấp trên — tạo phiếu con, dòng gốc chuyển Chờ hàng về',
  security: [{ bearerAuth: [] }],
  request: { params: stockRequestIdParams, body: { content: { 'application/json': { schema: escalateStockRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(escalateStockRequestResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_request.approve'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant/chi nhánh khác, hoặc ngoài Khoa/Phòng)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION), trạng thái phiếu không cho phép (STOCK_REQUEST_INVALID_STATE) hoặc công tắc tắt (STOCK_REQUEST_DISABLED)'),
    422: errorResponse('Không có kho cấp trên (STOCK_REQUEST_NO_SUPPLIER) hoặc dòng không còn phần thiếu'),
  },
});

// ============ Kho Thuốc GĐ4, phần "Điều chuyển kho" (docs/DECISIONS.md #170) ============
const stockTransferIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/transfers',
  tags: ['inventory'],
  summary: 'Danh sách Phiếu điều chuyển kho — cursor, lọc theo kho nguồn/đích/trạng thái',
  security: [{ bearerAuth: [] }],
  request: { query: listStockTransfersQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listStockTransfersResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/transfers/{id}',
  tags: ['inventory'],
  summary: 'Chi tiết 1 phiếu điều chuyển kèm dòng hàng — xem được nếu thuộc Khoa/Phòng quản lý kho nguồn HOẶC kho đích',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.read'),
    404: errorResponse('Không tìm thấy (không tồn tại, thuộc tenant khác, hoặc ngoài Khoa/Phòng quản lý cả 2 kho)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/transfers',
  tags: ['inventory'],
  summary: 'Tạo phiếu điều chuyển ở trạng thái Nháp — chưa đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createStockTransferRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    400: errorResponse('Kho nguồn và kho đích phải khác nhau'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.create'),
    404: errorResponse('Kho/Thuốc tham chiếu không tồn tại, hoặc kho nguồn ngoài Khoa/Phòng quản lý'),
    422: errorResponse('Thiếu lô cho thuốc quản lý theo lô'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/inventory/transfers/{id}',
  tags: ['inventory'],
  summary: 'Sửa phiếu Nháp — thay toàn bộ dòng hàng + header',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams, body: { content: { 'application/json': { schema: updateStockTransferRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    400: errorResponse('Kho nguồn và kho đích phải khác nhau'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.create'),
    404: errorResponse('Không tìm thấy, hoặc Kho/Thuốc tham chiếu không tồn tại'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_TRANSFER_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/transfers/{id}/ship',
  tags: ['inventory'],
  summary: 'Duyệt (xuất kho NGUỒN NGAY) — DRAFT→IN_TRANSIT, tự sinh Phiếu xuất TRANSFER_OUT',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams, body: { content: { 'application/json': { schema: shipStockTransferRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_TRANSFER_NOT_DRAFT)'),
    422: errorResponse('Không đủ tồn kho tại kho nguồn (STOCK_TRANSFER_INSUFFICIENT_STOCK)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/transfers/{id}/reject',
  tags: ['inventory'],
  summary: 'Từ chối phiếu Nháp — lý do bắt buộc, không đụng tồn kho',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams, body: { content: { 'application/json': { schema: rejectStockTransferRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không còn ở trạng thái Nháp (STOCK_TRANSFER_NOT_DRAFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/transfers/{id}/receive',
  tags: ['inventory'],
  summary: 'Kiểm nhận hàng (MỘT LẦN DUY NHẤT) — IN_TRANSIT→COMPLETED (nhận đủ) hoặc VARIANCE_PENDING (nhận thiếu, kèm lý do), cộng đúng SL thực nhận, tự sinh Phiếu nhập TRANSFER_IN (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams, body: { content: { 'application/json': { schema: receiveStockTransferRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.approve'),
    404: errorResponse('Không tìm thấy'),
    409: errorResponse('version không khớp, hoặc phiếu không ở trạng thái Đang vận chuyển (STOCK_TRANSFER_NOT_IN_TRANSIT)'),
    422: errorResponse('Nhận vượt số đã xuất, hoặc nhận thiếu số lượng nhưng chưa nhập ghi chú chênh lệch'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/transfers/pending-counts',
  tags: ['inventory'],
  summary: 'Chấm số trên menu Điều chuyển kho — phiếu đang chờ NHẬN ở chi nhánh này + phiếu chờ chi nhánh này (bên gửi) xử lý (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(getStockTransferPendingCountsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/transfers/shrinkage-report',
  tags: ['inventory'],
  summary: 'Báo cáo hao hụt điều chuyển kho theo khoảng ngày (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { query: getStockTransferShrinkageQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(getStockTransferShrinkageResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.report'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/transfers/{id}/reject-receipt',
  tags: ['inventory'],
  summary: 'Bên NHẬN từ chối nhận cả phiếu — IN_TRANSIT→RETURNING, hàng không vào kho nhận (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams, body: { content: { 'application/json': { schema: rejectStockTransferReceiptRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.approve'),
    404: errorResponse('Không tìm thấy, hoặc không thuộc kho nhận của chi nhánh đang làm việc'),
    409: errorResponse('version không khớp, hoặc phiếu không ở trạng thái Đang vận chuyển'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/transfers/{id}/confirm-return',
  tags: ['inventory'],
  summary: 'Bên GỬI xác nhận đã nhận lại hàng bị từ chối — RETURNING→RETURNED (nhận lại thiếu = hao hụt, bắt buộc ghi chú) (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams, body: { content: { 'application/json': { schema: confirmStockTransferReturnRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.approve'),
    404: errorResponse('Không tìm thấy, hoặc không thuộc kho gửi của chi nhánh đang làm việc'),
    409: errorResponse('version không khớp, hoặc phiếu không ở trạng thái Đang trả hàng'),
    422: errorResponse('Nhận lại thiếu nhưng chưa nhập ghi chú'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/inventory/transfers/{id}/resolve-variance',
  tags: ['inventory'],
  summary: 'Bên GỬI xử lý phần nhận thiếu — VARIANCE_PENDING→COMPLETED; từng dòng chọn hàng về kho gửi (phiếu nhập TRANSFER_RETURN) hoặc ghi hao hụt (docs/DECISIONS.md #233)',
  security: [{ bearerAuth: [] }],
  request: { params: stockTransferIdParams, body: { content: { 'application/json': { schema: resolveStockTransferVarianceRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(stockTransferDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_transfer.approve'),
    404: errorResponse('Không tìm thấy, hoặc không thuộc kho gửi của chi nhánh đang làm việc'),
    409: errorResponse('version không khớp, hoặc phiếu không ở trạng thái Chờ xử lý chênh lệch'),
  },
});

// ============ Kho Thuốc GĐ4, "Báo cáo Nhập-Xuất-Tồn" (docs/DECISIONS.md #170) ============

registry.registerPath({
  method: 'get',
  path: '/api/v1/inventory/reports/stock-ledger',
  tags: ['inventory'],
  summary: 'Báo cáo Nhập-Xuất-Tồn — Đầu kỳ/Nhập/Xuất/Cuối kỳ theo mặt hàng trong khoảng ngày',
  security: [{ bearerAuth: [] }],
  request: { query: getStockLedgerReportQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(getStockLedgerReportResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền stock_receipt.report'),
  },
});
// GET /api/v1/inventory/reports/stock-ledger/export không đăng ký OpenAPI — binary qua @Res(), web
// tải bằng downloadFile() (đúng lý do /cash-flow-report/export không có trong file này).

// ============ "Công nợ nhà cung cấp" — Phần A "Nền sổ công nợ" (docs/DECISIONS.md #180/#182) ============
const supplierDebtSupplierIdParams = z.object({ supplierId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/summaries',
  tags: ['supplier-debt'],
  summary: 'Tổng hợp công nợ MỌI nhà cung cấp — cột "Còn nợ" ở trang Nhà cung cấp + trang Công nợ nhà cung cấp',
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ includeInactive: z.enum(['true', 'false']).optional() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(listSupplierDebtSummariesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/{supplierId}/summary',
  tags: ['supplier-debt'],
  summary: 'Dải metric đầu trang chi tiết NCC — Tổng tiền hàng/Đã thanh toán/Còn nợ/Chờ duyệt',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(supplierDebtSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/{supplierId}/ledger',
  tags: ['supplier-debt'],
  summary: 'Tab "Sổ công nợ" — mọi bút toán, cũ→mới, lọc tuỳ chọn theo khoảng ngày phát sinh',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams, query: listSupplierDebtLedgerQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listSupplierDebtLedgerResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/{supplierId}/receipts',
  tags: ['supplier-debt'],
  summary: 'Tab "Phiếu nhập" — trạng thái đã trả/còn nợ từng khoản (PURCHASE/Nợ đầu kỳ), tính bằng allocateSupplierDebt()',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(listSupplierDebtReceiptsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/{supplierId}/opening-balance',
  tags: ['supplier-debt'],
  summary: 'Khai nợ đầu kỳ — chỉ 1 lần, chỉ khi NCC CHƯA có bút toán nào (Q7)',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams, body: { content: { 'application/json': { schema: recordSupplierDebtOpeningBalanceRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(supplierDebtSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.pay'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
    409: errorResponse('NCC đã có bút toán rồi (SUPPLIER_DEBT_OPENING_BALANCE_ALREADY_EXISTS)'),
  },
});

// ============ Phần B — "Thanh toán" (docs/DECISIONS.md #180/#182) ============
registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/{supplierId}/payment',
  tags: ['supplier-debt'],
  summary: 'Thanh toán công nợ trên TỔNG nợ — không chọn từng phiếu, chặn trả vượt (đã trừ phiếu chi chờ duyệt)',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams, body: { content: { 'application/json': { schema: recordSupplierDebtPaymentRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(supplierDebtSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.pay'),
    404: errorResponse('Không tìm thấy nhà cung cấp/quỹ chi'),
    422: errorResponse('Số tiền vượt quá công nợ còn lại'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/payments',
  tags: ['supplier-debt'],
  summary: 'Trang "Phiếu thanh toán NCC" (mọi NCC, lọc được theo 1 NCC) + tab "Thanh toán" ở trang chi tiết NCC',
  security: [{ bearerAuth: [] }],
  request: { query: listSupplierDebtPaymentsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listSupplierDebtPaymentsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
  },
});

// ============ Phần C — "Trả hàng NCC" (docs/DECISIONS.md #180/#182) ============
registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/{supplierId}/refund',
  tags: ['supplier-debt'],
  summary: '"Thu tiền NCC hoàn lại" (Q8) — CHỈ hợp lệ khi NCC đang nợ lại phòng khám (balance<0)',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams, body: { content: { 'application/json': { schema: recordSupplierDebtRefundRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(supplierDebtSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.pay'),
    404: errorResponse('Không tìm thấy nhà cung cấp/quỹ nhận'),
    422: errorResponse('NCC không đang nợ lại, hoặc số tiền vượt quá số nợ lại'),
  },
});

// ============ Phần D — "Luồng xử lý sai sót" (docs/DECISIONS.md #180/#182) ============
registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/adjustments',
  tags: ['supplier-debt'],
  summary: 'Lập "Phiếu điều chỉnh công nợ" (Tăng/Giảm) hoặc "Đề nghị huỷ" (VOID_REQUEST) — chờ duyệt, KHÔNG đụng sổ/tồn kho',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createSupplierDebtAdjustmentRequestSchema } } } },
  responses: {
    201: jsonResponse('Thành công', envelope(supplierDebtAdjustmentSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.adjust'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
    422: errorResponse('Phiếu đích không hợp lệ để đề nghị huỷ, hoặc dữ liệu sai theo kind'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/adjustments',
  tags: ['supplier-debt'],
  summary: 'Tab "Nhật ký điều chỉnh" (trang NCC) + badge "Có điều chỉnh" trên phiếu nhập/xuất gốc',
  security: [{ bearerAuth: [] }],
  request: { query: listSupplierDebtAdjustmentsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listSupplierDebtAdjustmentsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/adjustments/{id}/approve',
  tags: ['supplier-debt'],
  summary: 'Duyệt Phiếu điều chỉnh/Đề nghị huỷ — CHỈ cần supplier_debt.approve (không cần quyền duyệt phiếu gốc)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: approveSupplierDebtAdjustmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(supplierDebtAdjustmentSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.approve'),
    404: errorResponse('Không tìm thấy phiếu điều chỉnh'),
    409: errorResponse('Phiếu đã được xử lý trước đó, hoặc lệch version (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/adjustments/{id}/reject',
  tags: ['supplier-debt'],
  summary: 'Từ chối Phiếu điều chỉnh/Đề nghị huỷ — bắt buộc lý do, không đụng sổ/tồn kho',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }), body: { content: { 'application/json': { schema: rejectSupplierDebtAdjustmentRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(supplierDebtAdjustmentSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.approve'),
    404: errorResponse('Không tìm thấy phiếu điều chỉnh'),
    409: errorResponse('Phiếu đã được xử lý trước đó, hoặc lệch version (CONCURRENT_MODIFICATION)'),
  },
});

// ============ Phần E — "Đối chiếu & chốt công nợ theo kỳ" (docs/DECISIONS.md #182 câu 3) ============
registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/{supplierId}/reconciliation-preview',
  tags: ['supplier-debt'],
  summary: 'Xem trước chênh lệch "số hệ thống" so với "số NCC xác nhận" tại 1 ngày — chỉ đọc, không ghi gì',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams, query: previewSupplierDebtReconciliationQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(previewSupplierDebtReconciliationResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/{supplierId}/reconciliations',
  tags: ['supplier-debt'],
  summary: 'Lập "Biên bản đối chiếu" — khớp thì tự Chốt ngay, lệch thì tự sinh Phiếu điều chỉnh Chờ duyệt',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams, body: { content: { 'application/json': { schema: createSupplierDebtReconciliationRequestSchema } } } },
  responses: {
    201: jsonResponse('Thành công', envelope(supplierDebtReconciliationSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.adjust'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
    409: errorResponse('Ngày đối chiếu không sau ngày của biên bản đã chốt gần nhất (SUPPLIER_DEBT_RECONCILIATION_AS_OF_DATE_TOO_EARLY)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/supplier-debt/{supplierId}/reconciliations',
  tags: ['supplier-debt'],
  summary: 'Tab "Đối chiếu & Chốt kỳ" (trang chi tiết NCC) — lịch sử biên bản đối chiếu',
  security: [{ bearerAuth: [] }],
  request: { params: supplierDebtSupplierIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(listSupplierDebtReconciliationsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/supplier-debt/{supplierId}/reconciliations/{id}/finalize',
  tags: ['supplier-debt'],
  summary: 'Chốt biên bản đối chiếu (đường lệch, sau khi Phiếu điều chỉnh liên kết đã Duyệt)',
  security: [{ bearerAuth: [] }],
  request: {
    params: supplierDebtSupplierIdParams.extend({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: finalizeSupplierDebtReconciliationRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Thành công', envelope(supplierDebtReconciliationSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.approve'),
    404: errorResponse('Không tìm thấy biên bản'),
    409: errorResponse('Biên bản chưa sẵn sàng Chốt (phiếu điều chỉnh chưa Duyệt xong, hoặc biên bản không còn DRAFT) — SUPPLIER_DEBT_RECONCILIATION_NOT_READY'),
  },
});

// ===== Cận lâm sàng GĐ1 — Danh mục (docs/DECISIONS.md #212) =====

const technicalServiceIdParams = z.object({ id: z.string().uuid() });

// ===== Gửi mẫu đối tác — hàng đợi gửi mẫu (docs/DECISIONS.md #291) =====

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-dispatch/pending',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — mẫu "Chờ gửi" của chi nhánh đang làm việc kèm đối tác + giá trả từng cặp (giá chỉ có số khi người xem thấy giá vốn)',
  security: [{ bearerAuth: [] }],
  request: { query: listLabPartnerQueueQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listLabPartnerPendingResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.read'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-dispatch/sent',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — mẫu "Đã gửi, chờ kết quả" (lọc theo đối tác/từ khoá), kèm hạn trả và cờ quá hạn',
  security: [{ bearerAuth: [] }],
  request: { query: listLabPartnerQueueQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listLabPartnerSentResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.read'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-dispatch/counts',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — chỉ các số đếm (chờ gửi, đã gửi, đã có kết quả, chờ duyệt) cho chấm số ở menu',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ counts: labPartnerQueueCountsSchema }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.read'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

const labPartnerStatementParams = z.object({ supplierId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-statement/{supplierId}',
  tags: ['lab-partner'],
  summary: 'Bảng kê mẫu xét nghiệm gửi đối tác — theo MỘT đối tác, chung cả công ty; kỳ theo ngày nhận kết quả hoặc ngày gửi; kèm số dư đầu/cuối kỳ theo sổ công nợ',
  security: [{ bearerAuth: [] }],
  request: { params: labPartnerStatementParams, query: labPartnerStatementQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(labPartnerStatementResponseSchema)),
    400: errorResponse('Khoảng ngày hoặc bộ lọc không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp/đối tác'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-statement/{supplierId}/pending-summary',
  tags: ['lab-partner'],
  summary: 'Mẫu đã gửi đang chờ kết quả của một đối tác (số mẫu + tổng giá trả dự kiến, chưa ghi nợ)',
  security: [{ bearerAuth: [] }],
  request: { params: labPartnerStatementParams },
  responses: {
    200: jsonResponse('Thành công', envelope(labPartnerPendingSummarySchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp/đối tác'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-statement/{supplierId}/export',
  tags: ['lab-partner'],
  summary: 'Xuất Excel bảng kê mẫu gửi đối tác theo bộ lọc đang xem (quyền supplier_debt.read, ghi nhật ký kiểm toán)',
  security: [{ bearerAuth: [] }],
  request: { params: labPartnerStatementParams, query: labPartnerStatementQuerySchema },
  responses: {
    200: { description: 'Tệp .xlsx', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    400: errorResponse('Khoảng ngày hoặc bộ lọc không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền supplier_debt.read'),
    404: errorResponse('Không tìm thấy nhà cung cấp/đối tác'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-dispatch/awaiting',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — kết quả đối tác CHỜ bác sĩ duyệt (lọc theo lượt khám hoặc chỉ lượt của người gọi); công tắc tắt thì trả rỗng',
  security: [{ bearerAuth: [] }],
  request: { query: listLabPartnerAwaitingQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listLabPartnerAwaitingResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-dispatch/done',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — mẫu "Đã có kết quả" (đã nhận PDF; chờ duyệt hoặc đã duyệt), kèm đường dẫn PDF ký có hạn',
  security: [{ bearerAuth: [] }],
  request: { query: listLabPartnerQueueQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listLabPartnerDoneResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.read'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/lab-partner-dispatch/results',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — NHẬN kết quả: một tệp PDF (trường file) gắn cho nhiều dịch vụ của cùng đối tác (trường data = JSON); ghi nợ đối tác đúng giá đã chụp',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({ file: z.string().openapi({ format: 'binary', description: 'Tệp PDF kết quả (tối đa 10 MB)' }), data: z.string().openapi({ description: 'JSON của ReceiveLabPartnerResultRequest: { itemIds, receivedAt?, note? }' }) }),
        },
      },
    },
  },
  responses: {
    200: jsonResponse('Nhận thành công', envelope(receiveLabPartnerResultResponseSchema)),
    400: errorResponse('Không có tệp, không phải PDF, quá 10 MB hoặc dữ liệu kèm theo hỏng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.receive'),
    409: errorResponse('Mẫu không còn ở trạng thái "Đã gửi", hoặc công tắc đang tắt'),
    422: errorResponse('Khác đối tác, giờ nhận sai'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/lab-partner-dispatch/items/{itemId}/reject',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — đối tác KHÔNG nhận mẫu (lý do bắt buộc): mẫu về "Chờ gửi", lần gửi này không tính tiền',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: rejectLabPartnerItemRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ ok: z.boolean() }))),
    400: errorResponse('Thiếu lý do'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.receive'),
    404: errorResponse('Mẫu không ở trạng thái "Đã gửi" hoặc thuộc chi nhánh khác'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partner-dispatch/items/{itemId}/indicators',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — bảng chỉ số của một dịch vụ đã nhận kết quả (số đã nhập từ PDF, khoảng tham chiếu theo giới tính × tuổi, cờ ↑ ↓); ghi nhật ký xem',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ itemId: z.string().uuid() }) },
  responses: {
    200: jsonResponse('Thành công', envelope(labPartnerIndicatorSheetSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.read'),
    404: errorResponse('Dịch vụ chưa nhận kết quả hoặc thuộc chi nhánh khác'),
    409: errorResponse('Công tắc "Dùng đối tác xét nghiệm" đang tắt (LAB_PARTNER_DISABLED)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/lab-partner-dispatch/items/{itemId}/indicators',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — người nhận kết quả LƯU số chỉ số gõ từ PDF (tuỳ chọn, chỉ khi chưa duyệt); số sai định dạng thì không ghi gì',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: saveLabPartnerIndicatorsRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ total: z.number().int(), filled: z.number().int() }))),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.receive'),
    404: errorResponse('Dịch vụ chưa nhận kết quả hoặc thuộc chi nhánh khác'),
    409: errorResponse('Kết quả đã duyệt, chỉ số không thuộc dịch vụ hoặc bị trùng, hoặc công tắc đang tắt'),
    422: errorResponse('Số chỉ số sai định dạng (không ghi gì)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/lab-partner-dispatch/items/{itemId}/approve',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — bác sĩ DUYỆT kết quả đối tác (ký); quyền lab_result.approve',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: approveLabPartnerResultRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ ok: z.boolean() }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_result.approve'),
    404: errorResponse('Không có kết quả đã nhận cho dịch vụ này'),
    409: errorResponse('Kết quả đã được duyệt hoặc vừa được người khác xử lý'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/lab-partner-dispatch/items/{itemId}/return',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — TRẢ LẠI kỹ thuật viên (chưa duyệt): bỏ kết quả nháp, đảo bút toán nợ, mẫu về "Đã gửi chờ kết quả"',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: returnLabPartnerResultRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(z.object({ ok: z.boolean() }))),
    400: errorResponse('Thiếu lý do'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.receive'),
    404: errorResponse('Không có kết quả đã nhận cho dịch vụ này'),
    409: errorResponse('Kết quả đã được duyệt'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/lab-partner-dispatch',
  tags: ['lab-partner'],
  summary: 'Gửi mẫu đối tác — gửi một đợt cho MỘT đối tác; áp đúng giá của cặp dịch vụ × đối tác và chụp lại; đối tác chưa có giá → 422',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: sendLabPartnerSamplesRequestSchema } } } },
  responses: {
    200: jsonResponse('Gửi thành công', envelope(sendLabPartnerSamplesResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ (mẫu trùng, danh sách rỗng)'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_partner.send'),
    404: errorResponse('Mẫu không tồn tại hoặc thuộc chi nhánh/công ty khác'),
    409: errorResponse('Mẫu đã được gửi, hoặc công tắc đang tắt'),
    422: errorResponse('Đối tác không hợp lệ/chưa có giá trả, giờ gửi sai, hoặc mẫu chưa lấy'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-partners/summary',
  tags: ['technical-service'],
  summary: 'Gửi mẫu đối tác (#291) — số dịch vụ có giá trả của từng đối tác xét nghiệm (cột "Dịch vụ" ở danh mục đối tác)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(labPartnerSummaryResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/technical-services',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — liệt kê dịch vụ kỹ thuật (lọc loại/nhóm/tự làm-ra ngoài, tìm tên-mã-viết tắt) kèm đếm theo loại',
  security: [{ bearerAuth: [] }],
  request: { query: listTechnicalServicesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listTechnicalServicesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/technical-services/{id}',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — chi tiết dịch vụ kỹ thuật kèm đơn giá đa mức và chỉ số',
  security: [{ bearerAuth: [] }],
  request: { params: technicalServiceIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(technicalServiceDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/technical-services',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — tạo dịch vụ kỹ thuật, mã tự sinh theo loại (XN/CD/TD), kèm đơn giá + chỉ số',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createTechnicalServiceRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(technicalServiceDetailSchema)),
    400: errorResponse('Khoa/Phòng hoặc chỉ số không tồn tại / chỉ số trùng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.create'),
    409: errorResponse('Đơn giá cùng Loại giá chồng lấn ngày hiệu lực (TECHNICAL_SERVICE_PRICE_OVERLAP)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/technical-services/{id}',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — sửa/ẩn dịch vụ kỹ thuật, bắt buộc kèm version; gửi prices/indicators = thay TOÀN BỘ',
  security: [{ bearerAuth: [] }],
  request: {
    params: technicalServiceIdParams,
    body: { content: { 'application/json': { schema: updateTechnicalServiceRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(technicalServiceDetailSchema)),
    400: errorResponse('Khoa/Phòng hoặc chỉ số không tồn tại / chỉ số trùng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION) hoặc đơn giá chồng lấn'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-indicators',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — liệt kê chỉ số xét nghiệm (tìm tên/mã/ký hiệu)',
  security: [{ bearerAuth: [] }],
  request: { query: listLabIndicatorsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listLabIndicatorsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/lab-indicators/{id}',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — chi tiết chỉ số xét nghiệm kèm khoảng tham chiếu theo giới tính × tuổi',
  security: [{ bearerAuth: [] }],
  request: { params: technicalServiceIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(labIndicatorDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/lab-indicators',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — tạo chỉ số xét nghiệm, mã tự sinh (CS), kèm khoảng tham chiếu',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createLabIndicatorRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(labIndicatorDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.create'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/lab-indicators/{id}',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — sửa/ẩn chỉ số xét nghiệm, bắt buộc kèm version; gửi references = thay TOÀN BỘ',
  security: [{ bearerAuth: [] }],
  request: {
    params: technicalServiceIdParams,
    body: { content: { 'application/json': { schema: updateLabIndicatorRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(labIndicatorDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền technical_service.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp, hoặc đổi Kiểu giá trị khi chỉ số đang dùng trong dịch vụ (LAB_INDICATOR_VALUE_TYPE_LOCKED)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/result-templates',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — liệt kê mẫu kết quả (lọc theo dịch vụ), dùng chung toàn tenant',
  security: [{ bearerAuth: [] }],
  request: { query: listResultTemplatesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listResultTemplatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền result_template.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/result-templates',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — tạo mẫu kết quả (chỉ lời Mô tả/Kết luận). Mẫu siêu âm có ô số (`measureKind`, #363) được để trống dịch vụ',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createResultTemplateRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(resultTemplateItemSchema)),
    400: errorResponse('Dịch vụ không tồn tại / mẫu rỗng / câu mẫu về thai có chữ chỉ giới tính'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền result_template.manage; mẫu có ô số cần thêm technical_service.update'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/result-templates/{id}',
  tags: ['technical-service'],
  summary: 'Cận lâm sàng GĐ1 — sửa/ẩn/đặt mặc định mẫu kết quả, bắt buộc kèm version',
  security: [{ bearerAuth: [] }],
  request: {
    params: technicalServiceIdParams,
    body: { content: { 'application/json': { schema: updateResultTemplateRequestSchema } } },
  },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(resultTemplateItemSchema)),
    400: errorResponse('Mẫu rỗng sau khi sửa / câu mẫu về thai có chữ chỉ giới tính'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền result_template.manage; mẫu có ô số cần thêm technical_service.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});


// ---------------------------------------------------------------------------------------------
// Cận lâm sàng GĐ2 — Gói dịch vụ + Bảng giá có thời hạn (docs/DECISIONS.md #212)
// ---------------------------------------------------------------------------------------------
const pricingIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/service-packages',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — liệt kê gói dịch vụ kèm giá gói/tổng giá lẻ/khách lợi (orderableOnly = chỉ gói dùng được hôm nay)',
  security: [{ bearerAuth: [] }],
  request: { query: listServicePackagesQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listServicePackagesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_package.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/service-packages/{id}',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — chi tiết gói dịch vụ kèm dịch vụ con và giá lẻ',
  security: [{ bearerAuth: [] }],
  request: { params: pricingIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(servicePackageDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_package.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/service-packages',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — tạo gói dịch vụ, mã tự sinh (GOI), giá cố định hoặc tổng trừ chiết khấu',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createServicePackageRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(servicePackageDetailSchema)),
    400: errorResponse('Dữ liệu sai: thiếu giá cố định, dịch vụ con trùng/không tồn tại, chiết khấu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_package.create'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/service-packages/{id}',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — sửa/ngừng gói dịch vụ, bắt buộc kèm version; gửi items = thay TOÀN BỘ dịch vụ con',
  security: [{ bearerAuth: [] }],
  request: { params: pricingIdParams, body: { content: { 'application/json': { schema: updateServicePackageRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(servicePackageDetailSchema)),
    400: errorResponse('Dữ liệu sai'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_package.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/price-lists',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — liệt kê bảng giá có thời hạn kèm dòng "Bảng giá chung" ảo (BG0000, ưu tiên 0) và đếm theo trạng thái',
  security: [{ bearerAuth: [] }],
  request: { query: listPriceListsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listPriceListsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/price-lists/items/search',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — tìm mặt hàng (dịch vụ khám/kỹ thuật/gói/thuốc/vật tư, gõ không dấu) kèm giá mặc định từng Loại giá/Bậc đơn vị',
  security: [{ bearerAuth: [] }],
  request: { query: searchPriceableItemsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(searchPriceableItemsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/price-lists/lookup',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — "Tra thử giá": mọi bảng giá chứa mặt hàng vào một ngày, bảng nào thắng/bị đè, Bảng giá chung ở cuối',
  security: [{ bearerAuth: [] }],
  request: { query: lookupPriceQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(lookupPriceResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.read'),
    404: errorResponse('Mặt hàng không tồn tại'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/price-lists/resolve',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — tính giá áp dụng hàng loạt theo ngày tiếp nhận/lập phiếu (không ghi gì; POST chỉ vì có body)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: resolvePricesRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(resolvePricesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/price-lists/{id}',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — chi tiết bảng giá kèm các dòng (giá mặc định + giá áp dụng)',
  security: [{ bearerAuth: [] }],
  request: { params: pricingIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(priceListDetailSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.read'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/price-lists',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — tạo bảng giá có thời hạn (mã BG tự sinh, ưu tiên ≥ 1, cao thắng) kèm các dòng',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createPriceListRequestSchema } } } },
  responses: {
    200: jsonResponse('Tạo thành công', envelope(priceListDetailSchema)),
    400: errorResponse('Dữ liệu sai: ngày ngược, dòng trùng phạm vi, mặt hàng không tồn tại/sai loại, Giá mới thiếu Loại giá/Đơn vị'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.create'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/price-lists/{id}',
  tags: ['pricing'],
  summary: 'Cận lâm sàng GĐ2 — sửa/ngừng bảng giá (isActive=false), bắt buộc kèm version; gửi lines = thay TOÀN BỘ dòng',
  security: [{ bearerAuth: [] }],
  request: { params: pricingIdParams, body: { content: { 'application/json': { schema: updatePriceListRequestSchema } } } },
  responses: {
    200: jsonResponse('Sửa thành công', envelope(priceListDetailSchema)),
    400: errorResponse('Dữ liệu sai'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.update'),
    404: errorResponse('Không tìm thấy (không tồn tại hoặc thuộc tenant khác)'),
    409: errorResponse('version không khớp (CONCURRENT_MODIFICATION)'),
  },
});

// ---------------------------------------------------------------------------------------------
// Cận lâm sàng GĐ3 — Chỉ định của bác sĩ (docs/DECISIONS.md #212)
// ---------------------------------------------------------------------------------------------
const clinicalOrderParams = z.object({ encounterId: z.string().uuid() });

// ---- Chỉ định tiêm (#341 lát 4a) ----
const vaccinationOrderParams = z.object({ encounterId: z.string().uuid() });
const vaccinationOrderRefParams = z.object({ encounterId: z.string().uuid(), orderId: z.string().uuid() });
const vaccinationOrderCommon = {
  401: errorResponse('Thiếu hoặc sai access token'),
  404: errorResponse('Không tìm thấy lượt khám/phiếu (không tồn tại, thuộc chi nhánh/công ty khác hoặc ngoài phạm vi bác sĩ)'),
};

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{encounterId}/vaccination-orders',
  tags: ['vaccination-order'],
  summary: 'Chỉ định tiêm của lượt khám: các phiếu (phiếu nháp nếu có ở cuối), mũi gói chỉ định được (gói ở chi nhánh đang làm việc), danh mục vắc-xin cho mũi tiêm lẻ (giá hôm nay, mũi gợi ý)',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationOrderParams },
  responses: { 200: jsonResponse('Thành công', envelope(getVaccinationOrderResponseSchema)), 403: errorResponse('Không có quyền clinical_order.read'), 409: errorResponse('Chưa bật gói Tiêm chủng'), ...vaccinationOrderCommon },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{encounterId}/vaccination-orders/draft',
  tags: ['vaccination-order'],
  summary: '"Lưu nháp" chỉ định tiêm: thay toàn bộ mũi của phiếu nháp (tạo phiếu nháp/phiếu bổ sung nếu chưa có). Mũi gói bị bỏ tick ghi nhật ký kèm lý do',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationOrderParams, body: { content: { 'application/json': { schema: saveVaccinationOrderRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(getVaccinationOrderResponseSchema)),
    403: errorResponse('Không có quyền clinical_order.create'),
    409: errorResponse('Lượt khám không đang khám, phiếu vừa đổi ở nơi khác hoặc chưa bật gói Tiêm chủng'),
    422: errorResponse('Mũi không hợp lệ (VACCINATION_ORDER_ITEM_INVALID): gói không dùng được, chưa đủ tuổi/khoảng cách, thiếu lý do tiêm lẻ…'),
    ...vaccinationOrderCommon,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{encounterId}/vaccination-orders/draft/sign',
  tags: ['vaccination-order'],
  summary: '"In & ký phiếu chỉ định tiêm": ký phiếu nháp (lượt khám vẫn đang khám), chốt giá tiêm lẻ và ghi tiền vào Thu ngân ngay',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationOrderParams, body: { content: { 'application/json': { schema: signVaccinationOrderRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã ký', envelope(getVaccinationOrderResponseSchema)),
    403: errorResponse('Không có quyền clinical_order.create'),
    409: errorResponse('Lượt khám không đang khám hoặc phiếu vừa đổi ở nơi khác'),
    422: errorResponse('Sản phẩm chưa có giá bán / gói không còn dùng được (VACCINATION_ORDER_ITEM_INVALID)'),
    ...vaccinationOrderCommon,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{encounterId}/vaccination-orders/quick-pack',
  tags: ['vaccination-order'],
  summary: '"Tạo gói nhanh tại đây": chốt gói tiêm cho bệnh nhân của lượt khám (chờ thanh toán) và thêm mũi hôm nay vào phiếu nháp — một transaction. Cần thêm quyền vaccine_pack.sell',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationOrderParams, body: { content: { 'application/json': { schema: vaccinationQuickPackRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã tạo gói và lưu nháp', envelope(getVaccinationOrderResponseSchema)),
    400: errorResponse('Gói không hợp lệ (mũi/sản phẩm/giá)'),
    403: errorResponse('Không có quyền clinical_order.create hoặc vaccine_pack.sell'),
    409: errorResponse('Lượt khám không đang khám hoặc phiếu vừa đổi ở nơi khác'),
    422: errorResponse('Mũi hôm nay không hợp lệ (VACCINATION_ORDER_ITEM_INVALID)'),
    ...vaccinationOrderCommon,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{encounterId}/vaccination-orders/{orderId}/items/{itemId}/cancel',
  tags: ['vaccination-order'],
  summary: '"Huỷ chỉ định" một mũi của phiếu đã ký (bắt buộc lý do): gỡ dòng tiền chưa thu, mũi gói trả về gói',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationOrderRefParams.extend({ itemId: z.string().uuid() }), body: { content: { 'application/json': { schema: cancelVaccinationOrderItemRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã huỷ', envelope(getVaccinationOrderResponseSchema)),
    403: errorResponse('Không có quyền clinical_order.create'),
    409: errorResponse('Mũi đã thu tiền / đã huỷ (VACCINATION_ORDER_LOCKED) hoặc phiếu vừa đổi ở nơi khác'),
    ...vaccinationOrderCommon,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{encounterId}/vaccination-orders/{orderId}/print',
  tags: ['vaccination-order'],
  summary: 'Ghi audit mỗi lần in phiếu chỉ định tiêm đã ký (web tự dựng bản in)',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationOrderRefParams },
  responses: { 200: jsonResponse('Đã ghi audit', envelope(z.object({ ok: z.boolean() }))), 403: errorResponse('Không có quyền clinical_order.read'), ...vaccinationOrderCommon },
});

// ---- Hàng đợi tiêm + Ghi mũi tiêm (#341 lát 4b) ----
const vaccinationQueueCommon = {
  401: errorResponse('Thiếu hoặc sai access token'),
  403: errorResponse('Không có quyền vaccination.administer'),
  404: errorResponse('Không tìm thấy (không tồn tại, thuộc chi nhánh/công ty khác)'),
};
const vaccinationQueueItemParams = z.object({ itemId: z.string().uuid() });
const vaccinationQueueEncounterParams = z.object({ encounterId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-queue',
  tags: ['vaccination-queue'],
  summary: 'Hàng đợi tiêm hôm nay của chi nhánh: chờ tiêm / đang tiêm / hoàn thành (chỉ mũi đã ký + đã thu), số bệnh nhân chờ thu',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(getVaccinationQueueResponseSchema)), 409: errorResponse('Chưa bật gói Tiêm chủng'), ...vaccinationQueueCommon },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-queue/stations',
  tags: ['vaccination-queue'],
  summary: 'Phòng tiêm + bàn của chi nhánh (bàn đã có người trực), bàn đang trực hôm nay và lựa chọn lần trước',
  security: [{ bearerAuth: [] }],
  responses: { 200: jsonResponse('Thành công', envelope(getVaccinationStationsResponseSchema)), 409: errorResponse('Chưa bật gói Tiêm chủng'), ...vaccinationQueueCommon },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-queue/session',
  tags: ['vaccination-queue'],
  summary: '"Bắt đầu trực": chọn phòng + bàn tiêm hôm nay (đổi bàn thì ca đang nhận đi theo)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: startVaccinationSessionRequestSchema } } } },
  responses: { 200: jsonResponse('Đã nhận bàn', envelope(getVaccinationStationsResponseSchema)), 409: errorResponse('Bàn đã có người trực (VACCINATION_QUEUE_CONFLICT) hoặc chưa bật gói Tiêm chủng'), ...vaccinationQueueCommon },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-queue/encounters/{encounterId}/claim',
  tags: ['vaccination-queue'],
  summary: '"Gọi vào": nhận mọi mũi sẵn sàng của bệnh nhân về bàn mình',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationQueueEncounterParams },
  responses: { 200: jsonResponse('Đã nhận ca', envelope(getVaccinationQueueResponseSchema)), 409: errorResponse('Chưa chọn bàn, bàn khác đang nhận hoặc không còn mũi chờ tiêm (VACCINATION_QUEUE_CONFLICT)'), ...vaccinationQueueCommon },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-queue/encounters/{encounterId}/release',
  tags: ['vaccination-queue'],
  summary: '"Trả lại hàng đợi": bỏ nhận các mũi chưa tiêm khỏi bàn mình',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationQueueEncounterParams },
  responses: { 200: jsonResponse('Đã trả lại', envelope(getVaccinationQueueResponseSchema)), 409: errorResponse('Chưa chọn bàn (VACCINATION_QUEUE_CONFLICT)'), ...vaccinationQueueCommon },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-queue/items/{itemId}/administer',
  tags: ['vaccination-queue'],
  summary: 'Dữ liệu hộp "Ghi mũi tiêm": bệnh nhân, chỉ định, kho chọn được, lô FEFO của đúng sản phẩm ở kho đang chọn',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationQueueItemParams, query: z.object({ warehouseId: z.string().uuid().optional() }) },
  responses: { 200: jsonResponse('Thành công', envelope(getVaccinationAdministerResponseSchema)), 409: errorResponse('Chưa chọn bàn, mũi chưa thu / đã tiêm / bàn khác đang nhận (VACCINATION_QUEUE_CONFLICT)'), ...vaccinationQueueCommon },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-queue/items/{itemId}/administer',
  tags: ['vaccination-queue'],
  summary: '"Ký & bắt đầu theo dõi": phiếu xuất "Xuất tiêm chủng" trừ đúng lô + dòng sổ tiêm đã ký + mũi "Đã tiêm" — một transaction',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationQueueItemParams, body: { content: { 'application/json': { schema: administerVaccinationRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã ghi mũi tiêm', envelope(getVaccinationQueueResponseSchema)),
    409: errorResponse('Chưa chọn bàn, mũi chưa thu / đã tiêm / bàn khác đang nhận (VACCINATION_QUEUE_CONFLICT)'),
    422: errorResponse('Lô không dùng được, thiếu lý do đổi lô, giờ tiêm ngoài hôm nay (VACCINATION_ADMINISTER_INVALID)'),
    ...vaccinationQueueCommon,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-queue/items/{itemId}/not-given',
  tags: ['vaccination-queue'],
  summary: '"Không tiêm được" (lý do bắt buộc): mũi gói trở về gói, mũi lẻ đã thu chờ hoàn tiền',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationQueueItemParams, body: { content: { 'application/json': { schema: notGivenVaccinationRequestSchema } } } },
  responses: { 200: jsonResponse('Đã ghi', envelope(getVaccinationQueueResponseSchema)), 409: errorResponse('Chưa chọn bàn, mũi chưa thu / đã tiêm / bàn khác đang nhận (VACCINATION_QUEUE_CONFLICT)'), ...vaccinationQueueCommon },
});

// ---- Theo dõi sau tiêm + sổ tiêm ở hồ sơ (#341 lát 4c) ----
const vaccinationRecordParams = z.object({ recordId: z.string().uuid() });
const vaccinationPatientParams = z.object({ patientId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-watch',
  tags: ['vaccination-watch'],
  summary: 'Theo dõi sau tiêm: mũi tiêm hôm nay ở chi nhánh chưa hoàn thành theo dõi (mặc định phòng đang trực; ALL = tất cả phòng tiêm)',
  security: [{ bearerAuth: [] }],
  request: { query: getVaccinationWatchQuerySchema },
  responses: { 200: jsonResponse('Thành công', envelope(getVaccinationWatchResponseSchema)), 409: errorResponse('Chưa bật gói Tiêm chủng'), ...vaccinationQueueCommon },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-watch/records/{recordId}/complete',
  tags: ['vaccination-watch'],
  summary: '"Hoàn thành tiêm": kết quả theo dõi đã ký + số phiếu xác nhận; chưa đủ số phút thì bắt buộc lý do về trước giờ',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationRecordParams, query: getVaccinationWatchQuerySchema, body: { content: { 'application/json': { schema: completeVaccinationObservationRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã hoàn thành', envelope(completeVaccinationObservationResponseSchema)),
    409: errorResponse('Mũi đã hoàn thành theo dõi (VACCINATION_RECORD_CONFLICT) hoặc chưa bật gói Tiêm chủng'),
    422: errorResponse('Về trước giờ thiếu lý do (VACCINATION_RECORD_INVALID)'),
    ...vaccinationQueueCommon,
  },
});

const vaccinationRecordCommon = {
  401: errorResponse('Thiếu hoặc sai access token'),
  404: errorResponse('Không tìm thấy (không tồn tại, thuộc công ty khác)'),
};

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-records/patient/{patientId}',
  tags: ['vaccination-records'],
  summary: 'Sổ tiêm của bệnh nhân (mọi chi nhánh): các mũi, lịch sử đính chính, gợi ý mũi kế tiếp theo ngày sinh',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationPatientParams },
  responses: { 200: jsonResponse('Thành công', envelope(getVaccinationBookResponseSchema)), 403: errorResponse('Không có quyền patient.read'), 409: errorResponse('Chưa bật gói Tiêm chủng'), ...vaccinationRecordCommon },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-records/patient/{patientId}',
  tags: ['vaccination-records'],
  summary: '"Ghi mũi đã tiêm nơi khác": không lô / sản phẩm / tiền / kho, khoá sau khi lưu',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationPatientParams, body: { content: { 'application/json': { schema: createExternalVaccinationRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã ghi', envelope(getVaccinationBookResponseSchema)),
    403: errorResponse('Không có quyền vaccination.record'),
    422: errorResponse('Mũi ngoài lịch, ngày ở tương lai hoặc trước ngày sinh (VACCINATION_RECORD_INVALID)'),
    ...vaccinationRecordCommon,
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/vaccination-records/{recordId}/amend',
  tags: ['vaccination-records'],
  summary: 'Đính chính một dòng sổ tiêm (lý do bắt buộc): bản mới trỏ bản cũ, bản cũ xoá mềm',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationRecordParams, body: { content: { 'application/json': { schema: amendVaccinationRecordRequestSchema } } } },
  responses: {
    200: jsonResponse('Đã đính chính', envelope(getVaccinationBookResponseSchema)),
    403: errorResponse('Không có quyền vaccination.record'),
    409: errorResponse('Lệch phiên bản, mũi của chi nhánh khác hoặc chưa hoàn thành theo dõi (VACCINATION_RECORD_CONFLICT)'),
    422: errorResponse('Dữ liệu đính chính không hợp lệ (VACCINATION_RECORD_INVALID)'),
    ...vaccinationRecordCommon,
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/vaccination-records/{recordId}/confirmation',
  tags: ['vaccination-records'],
  summary: 'Dữ liệu in lại phiếu xác nhận sau tiêm',
  security: [{ bearerAuth: [] }],
  request: { params: vaccinationRecordParams },
  responses: {
    200: jsonResponse('Thành công', envelope(vaccinationConfirmationSchema)),
    403: errorResponse('Không có quyền patient.read'),
    409: errorResponse('Mũi chưa hoàn thành theo dõi (VACCINATION_RECORD_CONFLICT)'),
    ...vaccinationRecordCommon,
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/encounters/{encounterId}/clinical-orders',
  tags: ['clinical-order'],
  summary: 'Cận lâm sàng GĐ3 — phiếu chỉ định cận lâm sàng của lượt khám (order=null khi chưa chỉ định gì), kèm dòng/gói/hoá đơn chứa tiền',
  security: [{ bearerAuth: [] }],
  request: { params: clinicalOrderParams },
  responses: {
    200: jsonResponse('Thành công', envelope(getClinicalOrderResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinical_order.read'),
    404: errorResponse('Không tìm thấy lượt khám (không tồn tại, thuộc tenant khác hoặc ngoài phạm vi bác sĩ)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/clinical-orders',
  tags: ['clinical-order'],
  summary:
    'Menu "Phiếu chỉ định" (#232) — sổ phiếu chỉ định cận lâm sàng của CHI NHÁNH đang làm việc theo nhóm (Xét nghiệm / CĐHA & Thăm dò chức năng / Chỉ định ra ngoài), khoảng ngày (mặc định hôm nay), tiến độ, bác sĩ, tìm kiếm; phân trang cursor',
  security: [{ bearerAuth: [] }],
  request: { query: listClinicalOrdersQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listClinicalOrdersResponseSchema)),
    400: errorResponse('Tham số sai định dạng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinical_order.read'),
    409: errorResponse('Chưa chọn chi nhánh làm việc (BRANCH_NOT_SELECTED)'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/encounters/{encounterId}/clinical-orders',
  tags: ['clinical-order'],
  summary:
    'Cận lâm sàng GĐ3 — "Lưu chỉ định": thay TOÀN BỘ danh sách (so khớp theo id). Dòng tại phòng khám lẻ ghi tiền vào hoá đơn khám đang chưa thu (không thì hoá đơn Cận lâm sàng riêng); gói = 1 dòng hoá đơn; dòng đã thu tiền không gỡ/đổi được',
  security: [{ bearerAuth: [] }],
  request: { params: clinicalOrderParams, body: { content: { 'application/json': { schema: saveClinicalOrderRequestSchema } } } },
  responses: {
    200: jsonResponse('Lưu thành công', envelope(getClinicalOrderResponseSchema)),
    400: errorResponse('Dữ liệu sai: dịch vụ không tồn tại/đã ngừng, dòng/gói không thuộc phiếu hoặc bị trùng'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinical_order.create'),
    404: errorResponse('Không tìm thấy lượt khám (hoặc không phải lượt khám của bác sĩ này)'),
    409: errorResponse('Lượt khám không ở IN_CONSULTATION (ENCOUNTER_NOT_IN_CONSULTATION) hoặc dòng đã thu tiền/đã thực hiện (CLINICAL_ORDER_ITEM_LOCKED)'),
    422: errorResponse('Dịch vụ không tự làm (CLINICAL_ORDER_SERVICE_NOT_IN_HOUSE), chưa có đơn giá (CLINICAL_ORDER_PRICE_MISSING) hoặc gói không dùng được (CLINICAL_ORDER_PACKAGE_NOT_ORDERABLE)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{encounterId}/clinical-orders/print',
  tags: ['clinical-order'],
  summary: 'Cận lâm sàng GĐ3 — ghi audit mỗi lần in phiếu chỉ định (web tự dựng bản in từ dữ liệu đã tải)',
  security: [{ bearerAuth: [] }],
  request: { params: clinicalOrderParams },
  responses: {
    200: jsonResponse('Đã ghi audit; kèm chẩn đoán đủ để ghi lên phiếu', envelope(printClinicalOrderResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinical_order.read'),
    404: errorResponse('Lượt khám chưa có phiếu chỉ định (hoặc không tìm thấy)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/encounters/{encounterId}/clinical-orders/results-seen',
  tags: ['clinical-order'],
  summary: 'Hàng đợi khám (#221) — bác sĩ phụ trách mở tab "Kết quả cận lâm sàng": đánh dấu kết quả đã duyệt là ĐÃ XEM (người khác gọi thì marked = 0)',
  security: [{ bearerAuth: [] }],
  request: { params: clinicalOrderParams },
  responses: {
    200: jsonResponse('Số dòng đã đánh dấu', envelope(z.object({ marked: z.number().int().nonnegative() }))),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền clinical_order.read'),
    404: errorResponse('Không tìm thấy lượt khám (hoặc ngoài phạm vi)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/reception/doctor-queue/unseen-results',
  tags: ['reception'],
  summary: 'Hàng đợi khám (#221) — chấm số ở menu: số bệnh nhân đang khám của chính bác sĩ có kết quả cận lâm sàng mới chưa xem',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(doctorUnseenResultsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền encounter.read'),
  },
});

// ---------------------------------------------------------------------------------------------
// Cận lâm sàng GĐ4 đợt 1 — Hàng đợi, lấy mẫu / gọi vào phòng, nhập + duyệt kết quả (docs/DECISIONS.md #212)
// ---------------------------------------------------------------------------------------------
const paraclinicalItemParams = z.object({ itemId: z.string().uuid() });
const patientParaclinicalParams = z.object({ patientId: z.string().uuid() });
const patientParaclinicalItemParams = z.object({ patientId: z.string().uuid(), itemId: z.string().uuid() });

// Tách 2 menu (docs/DECISIONS.md #215): mỗi nhóm có đường dẫn + quyền riêng — Xét nghiệm `lab_result.*`, CĐHA & Thăm dò chức năng `imaging_result.*`.
const paraclinicalOpenApiGroups = [
  { key: 'lab', module: 'lab_result' },
  { key: 'imaging', module: 'imaging_result' },
] as const;

for (const g of paraclinicalOpenApiGroups) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/paraclinical/${g.key}/queue`,
    tags: ['paraclinical-result'],
    summary:
      'Cận lâm sàng GĐ4 — hàng đợi (xét nghiệm cùng phiếu + cùng trạng thái gộp 1 dòng; mỗi CĐHA/thăm dò 1 dòng) kèm số dòng từng tab. Việc chưa xong lấy mọi ngày; "Đã trả kết quả" chỉ lấy ngày đang xem',
    security: [{ bearerAuth: [] }],
    request: { query: listParaclinicalQueueQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(listParaclinicalQueueResponseSchema)),
      400: errorResponse('Tham số sai định dạng'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.read`),
    },
  });

  registry.registerPath({
    method: 'get',
    path: `/api/v1/paraclinical/${g.key}/results`,
    tags: ['paraclinical-result'],
    summary:
      'Menu "Tra cứu kết quả" (#232) — kết quả ĐÃ DUYỆT của chi nhánh đang làm việc theo khoảng ngày duyệt (mặc định 7 ngày): xét nghiệm 1 dòng/phiếu kèm số chỉ số bất thường, CĐHA/thăm dò 1 dòng/dịch vụ; lọc trạng thái, chỉ bất thường, tìm kiếm; phân trang cursor',
    security: [{ bearerAuth: [] }],
    request: { query: listParaclinicalLookupQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(listParaclinicalLookupResponseSchema)),
      400: errorResponse('Tham số sai định dạng'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.read`),
      409: errorResponse('Chưa chọn chi nhánh làm việc (BRANCH_NOT_SELECTED)'),
    },
  });

  // Tab "Kết quả cận lâm sàng" ở Hồ sơ bệnh nhân (docs/DECISIONS.md #234): kết quả ĐÃ DUYỆT theo BỆNH NHÂN, mọi chi nhánh.
  registry.registerPath({
    method: 'get',
    path: `/api/v1/paraclinical/${g.key}/patients/{patientId}/results`,
    tags: ['paraclinical-result'],
    summary:
      'Tab "Kết quả cận lâm sàng" ở hồ sơ bệnh nhân (#234) — mọi kết quả ĐÃ DUYỆT của bệnh nhân ở MỌI chi nhánh (mới nhất trước): xét nghiệm kèm các chỉ số bất thường, CĐHA/thăm dò kèm kết luận; lọc ngày/trạng thái/chỉ bất thường/tìm kiếm; kèm dải số tổng hợp; phân trang cursor. Ghi audit "xem hồ sơ bệnh nhân"',
    security: [{ bearerAuth: [] }],
    request: { params: patientParaclinicalParams, query: listPatientParaclinicalResultsQuerySchema },
    responses: {
      200: jsonResponse('Thành công', envelope(listPatientParaclinicalResultsResponseSchema)),
      400: errorResponse('Tham số sai định dạng'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.read`),
      409: errorResponse('Chưa chọn chi nhánh làm việc (BRANCH_NOT_SELECTED)'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: `/api/v1/paraclinical/${g.key}/patients/{patientId}/items/{itemId}/result`,
    tags: ['paraclinical-result'],
    summary: 'Tab "Kết quả cận lâm sàng" (#234) — mở một kết quả ĐÃ DUYỆT của bệnh nhân ở bất kỳ chi nhánh nào (bỏ lọc chi nhánh nhưng phải đúng bệnh nhân và đã duyệt). Ghi audit "xem"',
    security: [{ bearerAuth: [] }],
    request: { params: patientParaclinicalItemParams },
    responses: {
      200: jsonResponse('Thành công', envelope(getParaclinicalResultResponseSchema)),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.read`),
      404: errorResponse('Không tìm thấy kết quả của bệnh nhân này'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: `/api/v1/paraclinical/${g.key}/patients/{patientId}/items/{itemId}/result/print`,
    tags: ['paraclinical-result'],
    summary: 'Tab "Kết quả cận lâm sàng" (#234) — ghi audit in phiếu kết quả (web tự dựng bản in từ dữ liệu đã tải)',
    security: [{ bearerAuth: [] }],
    request: { params: patientParaclinicalItemParams },
    responses: {
      200: jsonResponse('Thành công', envelope(z.object({ ok: z.literal(true) }))),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.read`),
      404: errorResponse('Không tìm thấy kết quả của bệnh nhân này'),
    },
  });

  if (g.key === 'imaging') {
    registry.registerPath({
      method: 'get',
      path: '/api/v1/paraclinical/imaging/patients/{patientId}/care-episodes/{careEpisodeId}/ultrasounds',
      tags: ['paraclinical-result'],
      summary: 'Siêu âm thai của một thai kỳ (#363): bản đã duyệt ở mọi chi nhánh kèm số đo, và chỉ định đang chờ ở chi nhánh đang làm việc; mới nhất trước. Tuổi thai theo ngày dự sinh đang dùng. Ghi audit "xem hồ sơ bệnh nhân"',
      security: [{ bearerAuth: [] }],
      request: { params: z.object({ patientId: z.string().uuid(), careEpisodeId: z.string().uuid() }) },
      responses: {
        200: jsonResponse('Thành công', envelope(pregnancyUltrasoundListResponseSchema)),
        401: errorResponse('Thiếu hoặc sai access token'),
        403: errorResponse('Không có quyền imaging_result.read, hoặc chỉ có quyền xem danh sách (lễ tân)'),
        404: errorResponse('Không tìm thấy hồ sơ thai kỳ của bệnh nhân này'),
      },
    });
  }

  if (g.key === 'lab') {
    registry.registerPath({
      method: 'get',
      path: '/api/v1/paraclinical/lab/patients/{patientId}/indicators',
      tags: ['paraclinical-result'],
      summary: 'Tab "Kết quả cận lâm sàng" (#234) — danh sách chỉ số xét nghiệm dạng số của bệnh nhân (gộp theo mã chỉ số + đơn vị), kèm số lần đo và giá trị gần nhất',
      security: [{ bearerAuth: [] }],
      request: { params: patientParaclinicalParams },
      responses: {
        200: jsonResponse('Thành công', envelope(listPatientIndicatorsResponseSchema)),
        401: errorResponse('Thiếu hoặc sai access token'),
        403: errorResponse('Không có quyền lab_result.read'),
      },
    });

    registry.registerPath({
      method: 'get',
      path: '/api/v1/paraclinical/lab/patients/{patientId}/indicators/trend',
      tags: ['paraclinical-result'],
      summary: 'Tab "Kết quả cận lâm sàng" (#234) — diễn biến một chỉ số (cũ → mới): giá trị, cờ cao/thấp, khoảng tham chiếu đã áp từng lần, chi nhánh',
      security: [{ bearerAuth: [] }],
      request: { params: patientParaclinicalParams, query: patientIndicatorTrendQuerySchema },
      responses: {
        200: jsonResponse('Thành công', envelope(patientIndicatorTrendResponseSchema)),
        400: errorResponse('Tham số sai định dạng'),
        401: errorResponse('Thiếu hoặc sai access token'),
        403: errorResponse('Không có quyền lab_result.read'),
        404: errorResponse('Bệnh nhân chưa có lần đo nào của chỉ số này'),
      },
    });
  }

  // Xét nghiệm không còn `POST start`: lấy mẫu đi qua ống mẫu (docs/DECISIONS.md #220) — xem các đường dẫn `specimen-tubes` bên dưới.
  if (g.key === 'imaging') registry.registerPath({
    method: 'post',
    path: `/api/v1/paraclinical/${g.key}/start`,
    tags: ['paraclinical-result'],
    summary: 'Cận lâm sàng GĐ4 — "Lấy mẫu" / "Gọi vào phòng": các dòng cùng phiếu chuyển ORDERED → IN_PROGRESS. Chưa thu tiền thì chặn trừ khi phòng khám bật "thực hiện trước khi thu tiền"',
    security: [{ bearerAuth: [] }],
    request: { body: { content: { 'application/json': { schema: startParaclinicalItemsRequestSchema } } } },
    responses: {
      200: jsonResponse('Thành công', envelope(startParaclinicalItemsResponseSchema)),
      400: errorResponse('Dữ liệu sai'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.enter`),
      404: errorResponse('Dòng chỉ định không tồn tại hoặc thuộc tenant khác'),
      409: errorResponse('Dòng không ở trạng thái chờ lấy mẫu (PARACLINICAL_ITEM_INVALID_STATE), lượt khám đã huỷ hoặc chưa thu tiền (PARACLINICAL_PAYMENT_REQUIRED)'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: `/api/v1/paraclinical/${g.key}/items/{itemId}/result`,
    tags: ['paraclinical-result'],
    summary: 'Cận lâm sàng GĐ4 — màn nhập/xem kết quả của một dòng chỉ định (xét nghiệm cùng nhóm hiện chung 1 màn): chỉ số + khoảng tham chiếu theo giới tính/tuổi + cờ Cao/Thấp. Ghi audit "xem"',
    security: [{ bearerAuth: [] }],
    request: { params: paraclinicalItemParams },
    responses: {
      200: jsonResponse('Thành công', envelope(getParaclinicalResultResponseSchema)),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.read`),
      404: errorResponse('Không tìm thấy dòng chỉ định'),
      409: errorResponse('Chưa lấy mẫu / gọi vào phòng'),
    },
  });

  registry.registerPath({
    method: 'put',
    path: `/api/v1/paraclinical/${g.key}/items/{itemId}/result`,
    tags: ['paraclinical-result'],
    summary: 'Cận lâm sàng GĐ4 — lưu nháp kết quả, hoặc gửi duyệt khi submit=true (phải đủ chỉ số / mô tả + kết luận). Kết quả đã duyệt không sửa trực tiếp',
    security: [{ bearerAuth: [] }],
    request: { params: paraclinicalItemParams, body: { content: { 'application/json': { schema: saveParaclinicalResultRequestSchema } } } },
    responses: {
      200: jsonResponse('Lưu thành công', envelope(getParaclinicalResultResponseSchema)),
      400: errorResponse('Dữ liệu sai'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.enter`),
      404: errorResponse('Không tìm thấy dòng chỉ định'),
      409: errorResponse('Chưa lấy mẫu, đã duyệt (bản ký) hoặc lượt khám đã huỷ (PARACLINICAL_ITEM_INVALID_STATE)'),
      422: errorResponse('Kết quả chưa đủ hoặc giá trị không hợp lệ (PARACLINICAL_RESULT_INCOMPLETE)'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: `/api/v1/paraclinical/${g.key}/items/{itemId}/result/approve`,
    tags: ['paraclinical-result'],
    summary: 'Cận lâm sàng GĐ4 — "Duyệt & trả kết quả" (ký): lưu nội dung gửi kèm, kiểm đủ rồi ký mọi kết quả của nhóm trong cùng transaction; sau đó là bản ký bất biến',
    security: [{ bearerAuth: [] }],
    request: { params: paraclinicalItemParams, body: { content: { 'application/json': { schema: saveParaclinicalResultRequestSchema } } } },
    responses: {
      200: jsonResponse('Duyệt thành công', envelope(getParaclinicalResultResponseSchema)),
      400: errorResponse('Dữ liệu sai'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.approve`),
      404: errorResponse('Không tìm thấy dòng chỉ định'),
      409: errorResponse('Đã duyệt trước đó, chưa lấy mẫu hoặc lượt khám đã huỷ (PARACLINICAL_ITEM_INVALID_STATE)'),
      422: errorResponse('Kết quả chưa đủ hoặc giá trị không hợp lệ (PARACLINICAL_RESULT_INCOMPLETE)'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: `/api/v1/paraclinical/${g.key}/items/{itemId}/result/amend`,
    tags: ['paraclinical-result'],
    summary: 'Cận lâm sàng — "Đính chính" kết quả ĐÃ DUYỆT: đề nghị kèm lý do bắt buộc; bản đã ký được giữ nguyên (soft-delete) và thay bằng bản nháp sao chép nội dung, dịch vụ quay lại "Đang thực hiện"; bác sĩ có quyền Duyệt ký lại',
    security: [{ bearerAuth: [] }],
    request: { params: paraclinicalItemParams, body: { content: { 'application/json': { schema: amendParaclinicalResultRequestSchema } } } },
    responses: {
      200: jsonResponse('Đã mở bản đính chính', envelope(getParaclinicalResultResponseSchema)),
      400: errorResponse('Thiếu lý do đính chính'),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.enter`),
      404: errorResponse('Không tìm thấy dòng chỉ định'),
      409: errorResponse('Kết quả chưa duyệt hoặc vừa được người khác đính chính (PARACLINICAL_ITEM_INVALID_STATE)'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: `/api/v1/paraclinical/${g.key}/items/{itemId}/result/amend/cancel`,
    tags: ['paraclinical-result'],
    summary: 'Cận lâm sàng — huỷ đính chính đang soạn/chờ duyệt: bỏ bản nháp, khôi phục bản đã duyệt cũ',
    security: [{ bearerAuth: [] }],
    request: { params: paraclinicalItemParams },
    responses: {
      200: jsonResponse('Đã huỷ đính chính', envelope(getParaclinicalResultResponseSchema)),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.enter`),
      404: errorResponse('Không tìm thấy dòng chỉ định'),
      409: errorResponse('Không có đính chính đang soạn (PARACLINICAL_ITEM_INVALID_STATE)'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: `/api/v1/paraclinical/${g.key}/items/{itemId}/result/print`,
    tags: ['paraclinical-result'],
    summary: 'Cận lâm sàng GĐ4 — ghi audit mỗi lần in phiếu kết quả (web tự dựng bản in từ dữ liệu đã tải)',
    security: [{ bearerAuth: [] }],
    request: { params: paraclinicalItemParams },
    responses: {
      200: jsonResponse('Đã ghi audit', envelope(z.object({ ok: z.boolean() }))),
      401: errorResponse('Thiếu hoặc sai access token'),
      403: errorResponse(`Không có quyền ${g.module}.read`),
      404: errorResponse('Không tìm thấy kết quả'),
      409: errorResponse('Chưa lấy mẫu / gọi vào phòng'),
    },
  });

  if (g.key === 'imaging') {
    registry.registerPath({
      method: 'post',
      path: `/api/v1/paraclinical/${g.key}/items/{itemId}/images`,
      tags: ['paraclinical-result'],
      summary: 'Cận lâm sàng GĐ4 — thêm ảnh đính kèm (multipart "file", JPG/PNG ≤ 5MB, tối đa 8 ảnh) vào kết quả đang thực hiện; trả lại form kết quả',
      security: [{ bearerAuth: [] }],
      request: { params: paraclinicalItemParams },
      responses: {
        200: jsonResponse('Đã thêm ảnh', envelope(getParaclinicalResultResponseSchema)),
        400: errorResponse('Thiếu file hoặc ảnh không hợp lệ'),
        401: errorResponse('Thiếu hoặc sai access token'),
        403: errorResponse(`Không có quyền ${g.module}.enter`),
        404: errorResponse('Không tìm thấy dòng chỉ định'),
        409: errorResponse('Đã duyệt/chưa lấy mẫu, xét nghiệm không có ảnh hoặc quá 8 ảnh'),
      },
    });

    if (g.key === 'imaging') {
      registry.registerPath({
        method: 'post',
        path: `/api/v1/paraclinical/${g.key}/items/{itemId}/dicom`,
        tags: ['paraclinical-result'],
        summary: 'Đính tệp DICOM gốc (#299 bổ sung 6, multipart "file", ≤ 50MB, tối đa 4 tệp) vào kết quả đang thực hiện — chỉ khi công tắc "Dùng tệp DICOM" bật; trả lại form kết quả',
        security: [{ bearerAuth: [] }],
        request: { params: paraclinicalItemParams },
        responses: {
          200: jsonResponse('Đã đính tệp DICOM', envelope(getParaclinicalResultResponseSchema)),
          400: errorResponse('Thiếu tệp hoặc không phải DICOM'),
          401: errorResponse('Thiếu hoặc sai access token'),
          403: errorResponse(`Không có quyền ${g.module}.enter`),
          404: errorResponse('Không tìm thấy dòng chỉ định'),
          409: errorResponse('Công tắc "Dùng tệp DICOM" đang tắt (DICOM_DISABLED), đã duyệt/chưa lấy mẫu hoặc quá 4 tệp'),
        },
      });
    }

    registry.registerPath({
      method: 'delete',
      path: `/api/v1/paraclinical/${g.key}/images/{imageId}`,
      tags: ['paraclinical-result'],
      summary: 'Cận lâm sàng GĐ4 — gỡ ảnh đính kèm (soft-delete) khỏi kết quả chưa duyệt; trả lại form kết quả',
      security: [{ bearerAuth: [] }],
      request: { params: z.object({ imageId: z.string().uuid() }) },
      responses: {
        200: jsonResponse('Đã gỡ ảnh', envelope(getParaclinicalResultResponseSchema)),
        401: errorResponse('Thiếu hoặc sai access token'),
        403: errorResponse(`Không có quyền ${g.module}.enter`),
        404: errorResponse('Không tìm thấy ảnh'),
        409: errorResponse('Kết quả đã duyệt (bản ký)'),
      },
    });
  }
}

// Lấy mẫu xét nghiệm có ống mẫu, mã ống (SID) và tem mã vạch (docs/DECISIONS.md #220)
const specimenOrderParams = z.object({ orderId: z.string().uuid() });
const specimenTubeParams = z.object({ tubeId: z.string().uuid() });
const specimenCommonErrors = {
  400: errorResponse('Dữ liệu sai'),
  401: errorResponse('Thiếu hoặc sai access token'),
  403: errorResponse('Không có quyền lab_result.enter'),
  404: errorResponse('Phiếu/ống không tồn tại, thuộc tenant khác hoặc ngoài phạm vi Khoa/Phòng'),
  409: errorResponse('Ống/dòng không ở trạng thái cho phép (SPECIMEN_TUBE_INVALID_STATE, PARACLINICAL_ITEM_INVALID_STATE), chưa thu tiền (PARACLINICAL_PAYMENT_REQUIRED) hoặc bắt buộc quét tem (SPECIMEN_SCAN_REQUIRED)'),
};
registry.registerPath({
  method: 'post',
  path: '/api/v1/paraclinical/lab/orders/{orderId}/specimen-collection/open',
  tags: ['paraclinical-result'],
  summary: 'Lấy mẫu xét nghiệm — mở hộp thoại lấy mẫu của phiếu: sinh ống (kèm mã ống SID) cho xét nghiệm chưa có ống, gộp theo loại mẫu bệnh phẩm. Idempotent',
  security: [{ bearerAuth: [] }],
  request: { params: specimenOrderParams },
  responses: { 200: jsonResponse('Thành công', envelope(specimenCollectionResponseSchema)), ...specimenCommonErrors },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/paraclinical/lab/specimen-tubes/lookup',
  tags: ['paraclinical-result'],
  summary: 'Lấy mẫu xét nghiệm — tra mã ống (ô "Quét mã ống": súng quét USB gõ mã + Enter): trả phiếu, bệnh nhân, trạng thái ống và tab hàng đợi hiện tại',
  security: [{ bearerAuth: [] }],
  request: { query: lookupSpecimenTubeQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(lookupSpecimenTubeResponseSchema)),
    400: errorResponse('Thiếu mã ống'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền lab_result.read'),
    404: errorResponse('Không có ống mang mã này hoặc ngoài phạm vi Khoa/Phòng'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/paraclinical/lab/specimen-tubes/print',
  tags: ['paraclinical-result'],
  summary: 'Lấy mẫu xét nghiệm — ghi nhận in tem các ống (tăng số lần in; web tự dựng tem rồi mở hộp thoại in của trình duyệt)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: printSpecimenTubesRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(specimenCollectionResponseSchema)), ...specimenCommonErrors },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/paraclinical/lab/specimen-tubes/collect',
  tags: ['paraclinical-result'],
  summary: 'Lấy mẫu xét nghiệm — xác nhận đã lấy mẫu THEO TỪNG ỐNG (tay hoặc quét tem): ống PENDING → COLLECTED, các xét nghiệm trong ống ORDERED → IN_PROGRESS ("Đã lấy mẫu"). Ống chưa chọn ở lại "Chờ lấy mẫu"',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: collectSpecimenTubesRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(specimenCollectionResponseSchema)), ...specimenCommonErrors },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/paraclinical/lab/specimen-tubes/uncollect',
  tags: ['paraclinical-result'],
  summary: 'Lấy mẫu xét nghiệm — huỷ xác nhận đã lấy mẫu (kèm lý do): trả ống về "Chờ lấy mẫu". Chỉ khi chưa có kết quả nào (kể cả nháp)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: uncollectSpecimenTubesRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(specimenCollectionResponseSchema)), ...specimenCommonErrors },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/paraclinical/lab/specimen-tubes/{tubeId}/split',
  tags: ['paraclinical-result'],
  summary: 'Lấy mẫu xét nghiệm — "Tách" 1 xét nghiệm sang ống riêng (SID mới). Chỉ khi ống chưa in tem, chưa lấy và còn > 1 xét nghiệm',
  security: [{ bearerAuth: [] }],
  request: { params: specimenTubeParams, body: { content: { 'application/json': { schema: splitSpecimenTubeRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(specimenCollectionResponseSchema)), ...specimenCommonErrors },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/paraclinical/lab/specimen-tubes/{tubeId}/recollect',
  tags: ['paraclinical-result'],
  summary: 'Lấy mẫu xét nghiệm — huỷ ống & lấy lại mẫu (kèm lý do): ống cũ giữ ở CANCELLED, sinh ống mới (SID mới). Chỉ khi chưa có kết quả nào',
  security: [{ bearerAuth: [] }],
  request: { params: specimenTubeParams, body: { content: { 'application/json': { schema: recollectSpecimenTubeRequestSchema } } } },
  responses: { 200: jsonResponse('Thành công', envelope(specimenCollectionResponseSchema)), ...specimenCommonErrors },
});

// Thêm hàng loạt vào bảng giá: theo nhóm + nhập Excel (docs/DECISIONS.md #212, yêu cầu chủ dự án 07/10/2026)
registry.registerPath({
  method: 'get',
  path: '/api/v1/price-lists/items/groups',
  tags: ['price-list'],
  summary: 'Bảng giá — các nhóm mặt hàng chọn được ở hộp thoại "Thêm theo nhóm" (dịch vụ kỹ thuật theo Nhóm dịch vụ, thuốc/vật tư theo Nhóm thuốc...) kèm số mặt hàng',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listPriceableGroupsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/price-lists/items/by-groups',
  tags: ['price-list'],
  summary: 'Bảng giá — mặt hàng thuộc các nhóm đã chọn kèm giá mặc định hôm nay (POST chỉ vì có body, không ghi gì)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: itemsByGroupsRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(searchPriceableItemsResponseSchema)),
    400: errorResponse('Dữ liệu sai'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền price_list.read'),
  },
});

const leaveRequestIdParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/leave-requests',
  tags: ['leave-request'],
  summary: '"Đơn xin nghỉ" (#224) — scope personal chỉ thấy đơn của mình, global thấy cả phòng khám (lọc status/ngày/userId)',
  security: [{ bearerAuth: [] }],
  request: { query: listLeaveRequestsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listLeaveRequestsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/leave-requests/pending-count',
  tags: ['leave-request'],
  summary: 'Số đơn xin nghỉ chờ duyệt (chấm số Sidebar)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestPendingCountResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.approve'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/leave-requests/my-impact',
  tags: ['leave-request'],
  summary: 'Số lịch hẹn của chính mình nằm trong khung sắp xin nghỉ (dải cảnh báo hộp Xin nghỉ)',
  security: [{ bearerAuth: [] }],
  request: { query: leaveRequestMyImpactQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestMyImpactResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.create'),
    422: errorResponse('Quá khứ / chưa đăng ký ca (LEAVE_REQUEST_PAST_DATE, LEAVE_REQUEST_NO_SHIFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/leave-requests',
  tags: ['leave-request'],
  summary: 'Xin nghỉ MỘT NGÀY trên ca đã đăng ký (từng ca hoặc cả ngày) cho chính mình — đơn chờ duyệt',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createLeaveRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.create'),
    409: errorResponse('Sai trạng thái đơn / trùng khung giờ / version cũ'),
    422: errorResponse('Quá khứ / chưa đăng ký ca (LEAVE_REQUEST_PAST_DATE, LEAVE_REQUEST_NO_SHIFT)'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/leave-requests/on-behalf',
  tags: ['leave-request'],
  summary: 'Ghi nghỉ hộ nhân viên — duyệt luôn',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createLeaveRequestOnBehalfRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.file_on_behalf'),
    409: errorResponse('Sai trạng thái đơn / trùng khung giờ / version cũ'),
    422: errorResponse('Quá khứ / chưa đăng ký ca (LEAVE_REQUEST_PAST_DATE, LEAVE_REQUEST_NO_SHIFT)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/leave-requests/{id}/affected-appointments',
  tags: ['leave-request'],
  summary: 'Lịch hẹn còn SCHEDULED nằm trong khung nghỉ của đơn (hộp thoại Duyệt)',
  security: [{ bearerAuth: [] }],
  request: { params: leaveRequestIdParams },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestAffectedAppointmentsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.approve'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/leave-requests/{id}/approve',
  tags: ['leave-request'],
  summary: 'Duyệt đơn nghỉ (không tự duyệt đơn của mình)',
  security: [{ bearerAuth: [] }],
  request: { params: leaveRequestIdParams, body: { content: { 'application/json': { schema: approveLeaveRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.approve'),
    409: errorResponse('Sai trạng thái đơn / trùng khung giờ / version cũ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/leave-requests/{id}/reject',
  tags: ['leave-request'],
  summary: 'Từ chối đơn nghỉ — bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: { params: leaveRequestIdParams, body: { content: { 'application/json': { schema: rejectLeaveRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.approve'),
    409: errorResponse('Sai trạng thái đơn / trùng khung giờ / version cũ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/leave-requests/{id}/withdraw',
  tags: ['leave-request'],
  summary: 'Người gửi rút đơn khi chưa duyệt',
  security: [{ bearerAuth: [] }],
  request: { params: leaveRequestIdParams, body: { content: { 'application/json': { schema: withdrawLeaveRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.create'),
    409: errorResponse('Sai trạng thái đơn / trùng khung giờ / version cũ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/leave-requests/{id}/cancel',
  tags: ['leave-request'],
  summary: 'Huỷ đơn nghỉ ĐÃ DUYỆT — bắt buộc lý do',
  security: [{ bearerAuth: [] }],
  request: { params: leaveRequestIdParams, body: { content: { 'application/json': { schema: cancelLeaveRequestRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(leaveRequestItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền leave_request.approve'),
    409: errorResponse('Sai trạng thái đơn / trùng khung giờ / version cũ'),
  },
});

const submissionIdParams = z.object({ id: z.string().uuid() });
const swapIdParams = z.object({ id: z.string().uuid() });
const swapUserParams = z.object({ userId: z.string().uuid() });
const swapAssignmentParams = z.object({ assignmentId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/work-shift-assignments/submissions',
  tags: ['work-shift-assignment'],
  summary: '"Duyệt đăng ký ca theo tháng" (#225) — bảng đăng ký tháng của từng nhân viên (personal: của mình; global: cả phòng khám)',
  security: [{ bearerAuth: [] }],
  request: { query: listScheduleSubmissionsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listScheduleSubmissionsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/work-shift-assignments/submissions/pending-count',
  tags: ['work-shift-assignment'],
  summary: 'Số bảng đăng ký tháng chờ duyệt (chấm số)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(scheduleSubmissionPendingCountResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.approve'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments/submissions/submit',
  tags: ['work-shift-assignment'],
  summary: 'Nhân viên gửi duyệt CẢ THÁNG của mình (tháng sau tháng hiện tại, cần ≥1 ca)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: submitScheduleSubmissionRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(scheduleSubmissionItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.create'),
    409: errorResponse('Sai trạng thái / khoá lạc quan / quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments/submissions/{id}/approve',
  tags: ['work-shift-assignment'],
  summary: 'Duyệt bảng đăng ký tháng',
  security: [{ bearerAuth: [] }],
  request: { params: submissionIdParams, body: { content: { 'application/json': { schema: approveScheduleSubmissionRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(scheduleSubmissionItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.approve'),
    409: errorResponse('Sai trạng thái / khoá lạc quan / quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/work-shift-assignments/submissions/{id}/return',
  tags: ['work-shift-assignment'],
  summary: 'Trả lại bảng đăng ký tháng (về Nháp, bắt buộc lý do)',
  security: [{ bearerAuth: [] }],
  request: { params: submissionIdParams, body: { content: { 'application/json': { schema: returnScheduleSubmissionRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(scheduleSubmissionItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền work_shift_assignment.approve'),
    409: errorResponse('Sai trạng thái / khoá lạc quan / quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/shift-swaps',
  tags: ['shift-swap'],
  summary: '"Đổi ca" (#225) — yêu cầu đổi ca (personal: liên quan mình; global: lịch sử cả phòng khám)',
  security: [{ bearerAuth: [] }],
  request: { query: listShiftSwapsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listShiftSwapsResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/shift-swaps/incoming-count',
  tags: ['shift-swap'],
  summary: 'Số yêu cầu đổi ca đang chờ MÌNH xác nhận',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapCountResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/shift-swaps/unseen-count',
  tags: ['shift-swap'],
  summary: 'Số yêu cầu đổi ca MỚI chưa xem (quản lý, scope global)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapCountResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.read'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/shift-swaps/mark-seen',
  tags: ['shift-swap'],
  summary: 'Đánh dấu đã xem mọi yêu cầu đổi ca (quản lý, scope global)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapCountResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/shift-swaps/colleagues',
  tags: ['shift-swap'],
  summary: 'Đồng nghiệp có ca sắp tới',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(listShiftSwapColleaguesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/shift-swaps/colleagues/{userId}/assignments',
  tags: ['shift-swap'],
  summary: 'Ca sắp tới của một đồng nghiệp kèm cờ đổi được/lý do chặn',
  security: [{ bearerAuth: [] }],
  request: { params: swapUserParams },
  responses: {
    200: jsonResponse('Thành công', envelope(listShiftSwapCandidatesResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/shift-swaps/assignments/{assignmentId}/check',
  tags: ['shift-swap'],
  summary: 'Một ca CỦA MÌNH có đổi được không',
  security: [{ bearerAuth: [] }],
  request: { params: swapAssignmentParams },
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapCheckResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/shift-swaps',
  tags: ['shift-swap'],
  summary: 'Gửi yêu cầu đổi 2 ca cho nhau',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: createShiftSwapRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
    409: errorResponse('Sai trạng thái / khoá lạc quan / quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/shift-swaps/{id}/accept',
  tags: ['shift-swap'],
  summary: 'Người nhận xác nhận → đổi chủ 2 ca ngay',
  security: [{ bearerAuth: [] }],
  request: { params: swapIdParams, body: { content: { 'application/json': { schema: acceptShiftSwapRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
    409: errorResponse('Sai trạng thái / khoá lạc quan / quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/shift-swaps/{id}/decline',
  tags: ['shift-swap'],
  summary: 'Người nhận từ chối',
  security: [{ bearerAuth: [] }],
  request: { params: swapIdParams, body: { content: { 'application/json': { schema: declineShiftSwapRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
    409: errorResponse('Sai trạng thái / khoá lạc quan / quy tắc nghiệp vụ'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/shift-swaps/{id}/cancel',
  tags: ['shift-swap'],
  summary: 'Người gửi huỷ khi chưa xác nhận',
  security: [{ bearerAuth: [] }],
  request: { params: swapIdParams, body: { content: { 'application/json': { schema: cancelShiftSwapRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(shiftSwapItemSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền shift_swap.create'),
    409: errorResponse('Sai trạng thái / khoá lạc quan / quy tắc nghiệp vụ'),
  },
});


// ---- Chi phí vật tư theo dịch vụ (#297 GĐ4) ----
const consumptionEncounterParams = z.object({ encounterId: z.string().uuid() });
const consumptionIssueParams = z.object({ issueId: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/v1/service-consumption/norms',
  tags: ['service-consumption'],
  summary: 'Định mức vật tư/thuốc tiêu hao của một dịch vụ (quyền service_consumption.read; dữ liệu chung cả công ty)',
  security: [{ bearerAuth: [] }],
  request: { query: serviceNormQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(serviceNormResponseSchema)),
    400: errorResponse('Tham số không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_consumption.read'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/service-consumption/norms',
  tags: ['service-consumption'],
  summary: 'Thay nguyên định mức tiêu hao của một dịch vụ (quyền service_consumption.norm; danh sách rỗng = xoá hết)',
  security: [{ bearerAuth: [] }],
  request: { query: serviceNormQuerySchema, body: { content: { 'application/json': { schema: putServiceNormRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(serviceNormResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_consumption.norm'),
    404: errorResponse('Dịch vụ không tồn tại'),
    422: errorResponse('Có vật tư hoặc thuốc không còn trong danh mục'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/service-consumption/encounters/{encounterId}',
  tags: ['service-consumption'],
  summary: 'Dịch vụ của lượt khám kèm định mức và phiếu tiêu hao đã ghi (quyền service_consumption.read; giá vốn chỉ với service_consumption.report; ghi nhật ký xem)',
  security: [{ bearerAuth: [] }],
  request: { params: consumptionEncounterParams },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterConsumptionResponseSchema)),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_consumption.read'),
    404: errorResponse('Lượt khám không tồn tại hoặc thuộc chi nhánh khác'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/service-consumption/records',
  tags: ['service-consumption'],
  summary: 'Ghi vật tư/thuốc tiêu hao cho MỘT dịch vụ đã thực hiện (quyền service_consumption.record): tự chọn lô theo hạn dùng, trừ kho mặc định của chi nhánh, không thu thêm tiền',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: recordConsumptionRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterConsumptionResponseSchema)),
    400: errorResponse('Dữ liệu không hợp lệ'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_consumption.record'),
    404: errorResponse('Lượt khám hoặc dịch vụ không tồn tại'),
    409: errorResponse('Dịch vụ đã ghi tiêu hao (đảo phiếu cũ trước)'),
    422: errorResponse('Lượt khám chưa tiếp nhận / không đủ tồn kho'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/service-consumption/records/{issueId}/reverse',
  tags: ['service-consumption'],
  summary: 'Đảo phiếu tiêu hao và hoàn kho, bắt buộc lý do (quyền service_consumption.reverse)',
  security: [{ bearerAuth: [] }],
  request: { params: consumptionIssueParams, body: { content: { 'application/json': { schema: reverseConsumptionRequestSchema } } } },
  responses: {
    200: jsonResponse('Thành công', envelope(encounterConsumptionResponseSchema)),
    400: errorResponse('Thiếu lý do'),
    401: errorResponse('Thiếu hoặc sai access token'),
    403: errorResponse('Không có quyền service_consumption.reverse'),
    404: errorResponse('Phiếu không tồn tại'),
    409: errorResponse('Phiếu đã được đảo'),
  },
});

// ---- Hình ảnh & Tài liệu của bệnh nhân (#299) ----
const patientDocumentParams = z.object({ patientId: z.string().uuid(), documentId: z.string().uuid() });
const patientDocumentFolderParams = z.object({ patientId: z.string().uuid(), folderId: z.string().uuid() });
const patientDocPatientParams = z.object({ patientId: z.string().uuid() });
const documentErrors = {
  400: errorResponse('Dữ liệu hoặc tệp không hợp lệ (sai định dạng, rỗng, vượt 15 MB)'),
  401: errorResponse('Thiếu hoặc sai access token'),
  403: errorResponse('Không có quyền với loại tệp này (patient_document / patient_contract)'),
  404: errorResponse('Không tìm thấy hồ sơ, tệp, thư mục hoặc lượt khám'),
  409: errorResponse('version không khớp, tên thư mục trùng, thư mục còn tệp, tệp chỉ đọc, hồ sơ đã gộp hoặc công tắc "Dùng Hình ảnh & Tài liệu" đang tắt (PATIENT_DOCUMENTS_DISABLED)'),
};

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/documents',
  tags: ['patient-document'],
  summary: 'Danh sách hình ảnh và tài liệu của bệnh nhân (mới nhất trước, con trỏ) + tổng quan + thư mục tự tạo + quyền của người xem',
  security: [{ bearerAuth: [] }],
  request: { params: patientDocPatientParams, query: listPatientDocumentsQuerySchema },
  responses: {
    200: jsonResponse('Thành công', envelope(listPatientDocumentsResponseSchema)),
    401: documentErrors[401],
    403: documentErrors[403],
    404: documentErrors[404],
    409: documentErrors[409],
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/documents/{documentId}/thumbnail',
  tags: ['patient-document'],
  summary: 'Bổ sung ảnh thu nhỏ JPEG (≤ 200 KB) cho tệp ảnh chưa có — trình duyệt vẽ lại ảnh đã tải rồi gửi một lần; người gửi trước thắng, không đổi version của tệp',
  security: [{ bearerAuth: [] }],
  request: {
    params: patientDocumentParams,
    body: { content: { 'multipart/form-data': { schema: z.object({ thumbnail: z.string().openapi({ format: 'binary', description: 'Ảnh thu nhỏ JPEG' }) }) } } },
  },
  responses: { 200: jsonResponse('Thành công', envelope(patientDocumentThumbnailResultSchema)), ...documentErrors },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patient-documents/usage',
  tags: ['patient-document'],
  summary: 'Dung lượng đã dùng của mọi tệp gắn bệnh nhân trong công ty (tệp tải tay, kết quả cận lâm sàng, thẻ BHYT, ảnh đại diện) + dung lượng ổ chứa kho — Cấu hình chung',
  security: [{ bearerAuth: [] }],
  responses: {
    200: jsonResponse('Thành công', envelope(patientDocumentUsageSchema)),
    401: documentErrors[401],
    403: errorResponse('Không có quyền clinic_config.read'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/patients/{patientId}/documents/encounter-options',
  tags: ['patient-document'],
  summary: 'Lượt khám gần đây của bệnh nhân để chọn "Gắn với lượt khám"',
  security: [{ bearerAuth: [] }],
  request: { params: patientDocPatientParams },
  responses: {
    200: jsonResponse('Thành công', envelope(listPatientDocumentEncounterOptionsResponseSchema)),
    401: documentErrors[401],
    403: documentErrors[403],
    404: documentErrors[404],
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/documents',
  tags: ['patient-document'],
  summary: 'Tải lên MỘT tệp (JPG, PNG, PDF, DICOM; kiểm magic byte, tối đa 15 MB) kèm loại, thư mục, lượt khám, ghi chú',
  security: [{ bearerAuth: [] }],
  request: {
    params: patientDocPatientParams,
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({
            file: z.string().openapi({ format: 'binary', description: 'Tệp JPG, PNG, PDF hoặc DICOM' }),
            thumbnail: z.string().openapi({ format: 'binary', description: 'Tuỳ chọn: ảnh thu nhỏ JPEG ≤ 200 KB do trình duyệt tạo cho tệp ảnh; không đạt thì bị bỏ qua' }).optional(),
            category: z.enum(['PARACLINICAL', 'CLINICAL_PHOTO', 'CONTRACT', 'OTHER']),
            folderId: z.string().uuid().optional(),
            encounterId: z.string().uuid().optional(),
            note: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: { 200: jsonResponse('Tải lên thành công', envelope(patientDocumentSchema)), ...documentErrors },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/patients/{patientId}/documents/{documentId}',
  tags: ['patient-document'],
  summary: 'Sửa tên hiển thị, loại, thư mục, lượt khám, ghi chú của tệp tải tay (kèm version); tệp tham chiếu chỉ đọc',
  security: [{ bearerAuth: [] }],
  request: { params: patientDocumentParams, body: { content: { 'application/json': { schema: updatePatientDocumentRequestSchema } } } },
  responses: { 200: jsonResponse('Sửa thành công', envelope(z.object({ ok: z.boolean() }))), ...documentErrors },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/patients/{patientId}/documents/{documentId}',
  tags: ['patient-document'],
  summary: 'Xoá mềm tệp (bắt buộc ?reason= và ?version=); tệp trên đĩa giữ nguyên',
  security: [{ bearerAuth: [] }],
  request: { params: patientDocumentParams, query: removePatientDocumentQuerySchema },
  responses: { 200: jsonResponse('Xoá thành công', envelope(z.object({ removed: z.boolean() }))), ...documentErrors },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/patients/{patientId}/documents/folders',
  tags: ['patient-document'],
  summary: 'Tạo thư mục tự tạo (tên không trùng, không phân biệt hoa thường)',
  security: [{ bearerAuth: [] }],
  request: { params: patientDocPatientParams, body: { content: { 'application/json': { schema: createPatientDocumentFolderRequestSchema } } } },
  responses: { 200: jsonResponse('Tạo thành công', envelope(patientDocumentFolderSchema)), ...documentErrors },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/patients/{patientId}/documents/folders/{folderId}',
  tags: ['patient-document'],
  summary: 'Đổi tên thư mục (kèm version)',
  security: [{ bearerAuth: [] }],
  request: { params: patientDocumentFolderParams, body: { content: { 'application/json': { schema: renamePatientDocumentFolderRequestSchema } } } },
  responses: { 200: jsonResponse('Đổi tên thành công', envelope(z.object({ ok: z.boolean() }))), ...documentErrors },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/patients/{patientId}/documents/folders/{folderId}',
  tags: ['patient-document'],
  summary: 'Xoá mềm thư mục trống (kèm ?version=); thư mục còn tệp trả 409',
  security: [{ bearerAuth: [] }],
  request: { params: patientDocumentFolderParams, query: removePatientDocumentFolderQuerySchema },
  responses: { 200: jsonResponse('Xoá thành công', envelope(z.object({ removed: z.boolean() }))), ...documentErrors },
});

const generator = new OpenApiGeneratorV31(registry.definitions);
const document = generator.generateDocument({
  openapi: '3.1.0',
  info: { title: 'NEXAMed API', version: '1.0.0', description: 'Sinh tự động từ packages/shared — không sửa tay.' },
  servers: [{ url: '/' }],
});

const outDir = path.resolve(__dirname, '..', 'openapi');
mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'openapi.json');
writeFileSync(outFile, JSON.stringify(document, null, 2) + '\n', 'utf-8');

console.log(`Đã sinh ${outFile}`);
