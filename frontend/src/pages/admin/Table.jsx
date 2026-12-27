import { Loading } from "../../components/ui";

export default function Table({ columns, rows, empty, children }) {
  if (!rows) return <Loading />;
  if (!rows.length) return <p className="text-stone-600">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 text-stone-600">
          <tr>{columns.map((name) => <th key={name} scope="col" className="px-4 py-3 font-medium">{name}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-stone-100 [&_td]:px-4 [&_td]:py-3">{rows.map(children)}</tbody>
      </table>
    </div>
  );
}
