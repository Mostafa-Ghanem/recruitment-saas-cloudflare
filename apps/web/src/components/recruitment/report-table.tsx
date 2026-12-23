import { type ReactNode } from 'react'

/** A small report table; the first cell of each row names it. */
export function ReportTable({
  caption,
  columns,
  rows
}: {
  caption: string
  columns: ReadonlyArray<string>
  rows: ReadonlyArray<{ key: string; cells: ReadonlyArray<ReactNode> }>
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-start text-sm tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((label) => (
              <th
                scope="col"
                key={label}
                className="whitespace-nowrap p-2 text-start text-muted-foreground"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr className="border-t border-border" key={row.key}>
              {row.cells.map((cell, index) =>
                index === 0 ? (
                  <th
                    scope="row"
                    key={columns[index]}
                    className="max-w-48 break-words p-2 text-start"
                  >
                    <bdi>{cell}</bdi>
                  </th>
                ) : (
                  <td key={columns[index]} className="max-w-48 break-words p-2">
                    <bdi>{cell}</bdi>
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
