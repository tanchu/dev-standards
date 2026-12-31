const cn = (...classes: string[]) => classes.join(' ');

export function JsxCurly({ className }: { className: string }) {
  return (
    <div className={'flex'}>
      <p className={`grid`}>{'текст'}</p>
      <section
        className={`
          flex flex-col items-start gap-6
          @3xl:flex-row @3xl:items-start @3xl:gap-8
        `}
      >
        <span className={className} title={`Первая
Вторая`} />
      </section>
      <b className="flex min-h-screen w-full max-w-300 flex-col items-center justify-between gap-y-15 rounded-lg border px-4 py-8 max-laptop:px-4" />
      <i
        className={cn(`
          flex
          @3xl:grid
        `, className)}
      />
      <u
        className={`
          ${className}
          flex
          @3xl:grid
        `}
      />
    </div>
  );
}
