const periods = [["today", "Today"], ["week", "Week"], ["month", "Month"], ["all", "All"]];

export const periodDescriptions = {
  today: "Today",
  week: "Last 7 days",
  month: "This month",
  all: "All time",
};

export default function PeriodFilter({ value, onChange }) {
  return (
    <div aria-label="Home activity period" className="period-filter" role="group">
      {periods.map(([key, label]) => <button aria-pressed={value === key} key={key} onClick={() => onChange(key)} type="button">{label}</button>)}
    </div>
  );
}
