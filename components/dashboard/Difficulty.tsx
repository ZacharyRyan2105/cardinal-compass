export default function Difficulty({ value, size = 7 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" title={`Difficulty ${value}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="rounded-full" style={{ width: size, height: size, background: i <= value ? "#7c5cff" : "#e4dcf2" }} />
      ))}
    </span>
  );
}
