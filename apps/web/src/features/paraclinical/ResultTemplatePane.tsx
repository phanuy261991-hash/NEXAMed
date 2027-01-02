import { useRef, useState } from 'react';
import { ListChecks, Plus } from '@phosphor-icons/react';
import type { ResultTemplateItem, UltrasoundKind } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import { FetalSexTextarea } from '../ultrasound/FetalSexTextarea';
import { ULTRASOUND_FIELDS, ULTRASOUND_KINDS, ULTRASOUND_KIND_LABELS, ULTRASOUND_KIND_TOKENS, ULTRASOUND_TOKENS, findFetalSexWords, isObstetricKind } from '../ultrasound/ultrasound-model';
import { useCreateResultTemplateMutation, useResultTemplatesQuery, useTechnicalServicesQuery, useUpdateResultTemplateMutation } from './paraclinical.queries';

const normalize = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
const statusOf = (t: ResultTemplateItem) =>
  !t.isActive ? ({ tone: 'neutral', label: 'Đã ẩn' } as const) : t.technicalServiceId === null ? ({ tone: 'dark', label: 'Chưa dùng' } as const) : ({ tone: 'success', label: 'Đang dùng' } as const);
const upperFirst = (s: string): string => s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);

/** Pill "Mẫu kết quả" (docs/DECISIONS.md #212, bố cục bảng ở #363): mẫu dùng chung toàn công ty. Mẫu siêu âm có thêm bộ ô số, chỉ quản trị sửa; mẫu chỉ có chữ thì bác sĩ sửa được. */
export function ResultTemplatePane() {
  const canManage = useHasPermission('result_template', 'manage');
  const canManageMeasures = useHasPermission('technical_service', 'update');
  const query = useResultTemplatesQuery({ includeInactive: true });
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ResultTemplateItem | 'new' | null>(null);
  const canEdit = (t: ResultTemplateItem) => canManage && (t.measureKind === null || canManageMeasures);
  const needle = normalize(search.trim());
  const rows = (query.data?.items ?? [])
    .filter((t) => normalize([t.name, t.technicalServiceName, t.measureKind && ULTRASOUND_KIND_LABELS[t.measureKind]].filter(Boolean).join(' ')).includes(needle))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || Number(b.measureKind !== null) - Number(a.measureKind !== null));

  const columns: DataTableColumn<ResultTemplateItem>[] = [
    {
      key: 'name',
      header: 'Tên mẫu',
      cell: (t) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">{t.name}</span>
          {t.isDefault && <StatusBadge tone="info">Mặc định</StatusBadge>}
        </span>
      ),
    },
    { key: 'kind', header: 'Bộ ô số', nowrap: true, cell: (t) => (t.measureKind ? ULTRASOUND_KIND_LABELS[t.measureKind] : 'Không có') },
    {
      key: 'service',
      header: 'Dịch vụ dùng mẫu',
      cell: (t) =>
        t.technicalServiceName ?? (
          <span className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-orange-800">Chưa gắn</span>
            {canEdit(t) && (
              <Button type="button" variant="info" className="px-2.5 py-1 text-[13px]" aria-label={`Chọn dịch vụ cho mẫu ${t.name}`} onClick={() => setEditing(t)}>
                Chọn dịch vụ
              </Button>
            )}
          </span>
        ),
    },
    { key: 'status', header: 'Trạng thái', nowrap: true, cell: (t) => <StatusBadge tone={statusOf(t).tone}>{statusOf(t).label}</StatusBadge> },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (t) => (
        <Button type="button" variant="secondary" className="px-3 py-1 text-[13px]" aria-label={`${canEdit(t) ? 'Sửa' : 'Xem'} mẫu ${t.name}`} onClick={() => setEditing(t)}>
          {canEdit(t) ? 'Sửa' : 'Xem'}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3.5">
      <div className="flex items-end gap-3">
        <InputField id="rt-search" label="Tìm mẫu" className="flex-1" value={search} onChange={setSearch} />
        {canManage && (
          <Button type="button" className="mb-0.5" onClick={() => setEditing('new')}>
            <Plus size={15} weight="bold" aria-hidden="true" />
            Thêm mẫu
          </Button>
        )}
      </div>
      {query.isError && <ErrorBanner error={query.error} message="Không tải được danh sách mẫu kết quả." onRetry={() => void query.refetch()} />}
      {query.isPending && <Skeleton className="h-72 w-full rounded-lg" />}
      {query.data && <DataTable fill ariaLabel="Mẫu kết quả" columns={columns} rows={rows} getRowKey={(t) => t.id} minWidth={820} empty={<p className="py-6 text-center text-sm text-slate-600">{needle ? 'Không có mẫu nào khớp.' : 'Chưa có mẫu nào.'}</p>} />}
      {editing && <TemplateDialog template={editing === 'new' ? null : editing} readOnly={editing !== 'new' && !canEdit(editing)} canManageMeasures={canManageMeasures} onReload={() => void query.refetch()} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TemplateDialog({ template, readOnly, canManageMeasures, onReload, onClose }: { template: ResultTemplateItem | null; readOnly: boolean; canManageMeasures: boolean; onReload: () => void; onClose: () => void }) {
  const create = useCreateResultTemplateMutation();
  const update = useUpdateResultTemplateMutation();
  const { saveError, run } = useSaveAttempt();
  const servicesQuery = useTechnicalServicesQuery({ inHouse: true, includeInactive: false });
  const [name, setName] = useState(template?.name ?? '');
  const [kind, setKind] = useState<UltrasoundKind | ''>(template?.measureKind ?? '');
  const [serviceId, setServiceId] = useState(template?.technicalServiceId ?? '');
  const [description, setDescription] = useState(template?.descriptionText ?? '');
  const [conclusion, setConclusion] = useState(template?.conclusionText ?? '');
  const [isDefault, setIsDefault] = useState(template?.isDefault ?? false);
  const [showErrors, setShowErrors] = useState(false);
  // Ô chữ gõ gần nhất, để nút "Chèn ô tự điền" chèn đúng chỗ con trỏ.
  const lastField = useRef<'rt-desc' | 'rt-concl'>('rt-concl');
  const pending = create.isPending || update.isPending;

  const services = (servicesQuery.data?.items ?? []).filter((s) => s.serviceKind !== 'PROCEDURE' && (kind === '' || (s.serviceKind !== 'LAB' && s.resultType !== 'INDICATORS')));
  const service = servicesQuery.data?.items.find((s) => s.id === serviceId);
  const serviceOptions = [
    ...(serviceId === '' ? [{ value: '', label: 'Chọn dịch vụ' }] : []),
    // Dịch vụ đã ngừng dùng không còn trong danh sách nhưng mẫu vẫn gắn với nó.
    ...(serviceId !== '' && servicesQuery.data && !services.some((s) => s.id === serviceId) ? [{ value: serviceId, label: service?.name ?? template?.technicalServiceName ?? '' }] : []),
    ...services.map((s) => ({ value: s.id, label: s.name })),
  ];
  const hasDescription = kind === '' ? service?.serviceKind !== 'LAB' : ULTRASOUND_FIELDS[kind].description;
  const fetal = kind !== '' && isObstetricKind(kind);
  const texts = { description: hasDescription ? description.trim() : '', conclusion: conclusion.trim() };
  const errors = {
    name: name.trim() === '' ? 'Nhập tên mẫu.' : undefined,
    service: serviceId === '' ? 'Chọn dịch vụ dùng mẫu.' : undefined,
    text: texts.description === '' && texts.conclusion === '' ? 'Nhập mô tả hoặc kết luận.' : undefined,
  };
  const blocked = Object.values(errors).some(Boolean) || (fetal && findFetalSexWords(`${texts.description}\n${texts.conclusion}`).length > 0);

  async function save(patch: { isActive?: boolean } = {}) {
    setShowErrors(true);
    if (readOnly || blocked || pending) return;
    const body = { name: name.trim(), measureKind: kind || null, technicalServiceId: serviceId, isDefault };
    const ok = await run(() =>
      template === null
        ? create.mutateAsync({ ...body, isActive: true, ...(texts.description ? { descriptionText: texts.description } : {}), ...(texts.conclusion ? { conclusionText: texts.conclusion } : {}) })
        : update.mutateAsync({ id: template.id, body: { ...body, version: template.version, descriptionText: texts.description || null, conclusionText: texts.conclusion || null, ...patch } }),
    );
    if (ok) onClose();
  }

  function insertToken(token: string) {
    const id = hasDescription ? lastField.current : 'rt-concl';
    const field = document.getElementById(id) as HTMLTextAreaElement | null;
    if (!field) return;
    const [start, end] = [field.selectionStart, field.selectionEnd];
    const next = `${field.value.slice(0, start)}[${token}]${field.value.slice(end)}`;
    (id === 'rt-desc' ? setDescription : setConclusion)(next);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length + 2, start + token.length + 2);
    });
  }

  const title = template === null ? 'Thêm mẫu' : readOnly ? 'Mẫu kết quả' : 'Sửa mẫu';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form
        noValidate
        className="flex max-h-[94vh] w-full max-w-[704px] flex-col rounded-lg bg-white shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="px-6 pt-6">
          <ModalHeader icon={ListChecks} title={title} subtitle={readOnly ? 'Mẫu siêu âm có ô số do quản trị phòng khám giữ' : 'Mẫu kết quả'} onClose={onClose} />
        </div>
        <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-6 pb-2">
          {saveError && (
            <SaveErrorBanner
              message={saveError.message}
              onReload={
                saveError.conflict
                  ? () => {
                      onReload();
                      onClose();
                    }
                  : undefined
              }
            />
          )}
          <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4 border-0">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_215px]">
              <InputField id="rt-name" label="Tên mẫu" required autoFocus maxLength={200} value={name} onChange={setName} error={showErrors ? errors.name : undefined} />
              <Field id="rt-kind" label="Bộ ô số">
                <Combobox
                  id="rt-kind"
                  floating
                  disabled={readOnly || !canManageMeasures}
                  value={kind}
                  onChange={(v) => setKind(v as UltrasoundKind | '')}
                  options={[{ value: '', label: 'Không có' }, ...ULTRASOUND_KINDS.map((k) => ({ value: k, label: ULTRASOUND_KIND_LABELS[k] }))]}
                />
              </Field>
            </div>
            <Field id="rt-service" label="Dịch vụ dùng mẫu" required error={showErrors ? errors.service : undefined}>
              <Combobox id="rt-service" floating disabled={readOnly || servicesQuery.isPending} value={serviceId} onChange={setServiceId} options={serviceOptions} />
            </Field>
            {servicesQuery.isError && <ErrorBanner error={servicesQuery.error} message="Không tải được danh sách dịch vụ." onRetry={() => void servicesQuery.refetch()} />}
            {hasDescription && (
              <div onFocus={() => (lastField.current = 'rt-desc')}>
                <FetalSexTextarea id="rt-desc" label="Mô tả" rows={4} checked={fetal} disabled={readOnly} maxLength={10000} value={description} onChange={setDescription} />
              </div>
            )}
            <div onFocus={() => (lastField.current = 'rt-concl')}>
              <FetalSexTextarea id="rt-concl" label={service?.serviceKind === 'LAB' ? 'Nhận xét' : 'Kết luận'} rows={4} checked={fetal} disabled={readOnly} maxLength={5000} value={conclusion} onChange={setConclusion} />
              {showErrors && errors.text && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {errors.text}
                </p>
              )}
            </div>
            {kind !== '' && !readOnly && (
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-800">Chèn ô tự điền</p>
                <div className="flex flex-wrap gap-2">
                  {ULTRASOUND_KIND_TOKENS[kind].map((token) => (
                    <Button key={token} type="button" variant="secondary" className="px-2.5 py-1 text-[13px]" onClick={() => insertToken(ULTRASOUND_TOKENS[token])}>
                      {upperFirst(ULTRASOUND_TOKENS[token])}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <CheckField id="rt-default" label="Mẫu mặc định của dịch vụ" checked={isDefault} disabled={readOnly || template?.isActive === false} onChange={setIsDefault} />
          </fieldset>
        </div>
        <div className="flex items-center justify-between gap-2.5 px-6 py-4">
          {template && !readOnly ? (
            <Button type="button" variant="dangerGhost" disabled={pending} onClick={() => void save({ isActive: !template.isActive })}>
              {template.isActive ? 'Ẩn mẫu' : 'Dùng lại mẫu'}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose}>
              {readOnly ? 'Đóng' : 'Huỷ'}
            </Button>
            {!readOnly && (
              <Button type="submit" loading={pending}>
                Lưu
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
