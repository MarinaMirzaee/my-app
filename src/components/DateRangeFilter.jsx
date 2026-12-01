function DateRangeFilter({ from, to, onFromChange, onToChange }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
      <span className="whitespace-nowrap">Select date</span>
      <label className="flex items-center gap-2">
        <span>From</span>
        <input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(event) => onFromChange(event.target.value)}
          className="rounded border border-gray-300 bg-white px-3 py-2"
        />
      </label>
      <label className="flex items-center gap-2">
        <span>To</span>
        <input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(event) => onToChange(event.target.value)}
          className="rounded border border-gray-300 bg-white px-3 py-2"
        />
      </label>
      {(from || to) && (
        <button
          type="button"
          onClick={() => {
            onFromChange("");
            onToChange("");
          }}
          className="text-indigo-600 hover:underline"
        >
          Clear dates
        </button>
      )}
    </div>
  );
}

export default DateRangeFilter;
