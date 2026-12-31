/** Các dòng cộng tiền canh phải, dòng cuối đậm. `boxed` = có khung riêng (trong hộp thoại). */
export function SumBox({ rows, boxed = true }: { rows: { label: string; value: string; strong?: boolean }[]; boxed?: boolean }) {
  return (
    <dl className={`flex flex-col gap-1.5 ${boxed ? 'rounded-md border border-slate-200 px-4 py-3' : ''}`}>
      {rows.map((r) => (
        <div key={r.label} className={`flex justify-end gap-6 ${r.strong ? 'text-base font-semibold text-slate-900' : 'text-sm text-slate-700'}`}>
          <dt>{r.label}</dt>
          <dd className="min-w-[130px] text-right tabular-nums">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
