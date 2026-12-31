export function JsxCurly({ className }: { className: string }) {
  return (
    <div className={'flex'}>
      <p className={`grid`}>{'текст'}</p>
      <section
        className={`
          flex min-h-screen w-full max-w-300 flex-col items-center justify-between gap-y-15 rounded-lg border px-4 py-8
          max-laptop:px-4
        `}
      >
        <span className={className} />
      </section>
    </div>
  );
}
