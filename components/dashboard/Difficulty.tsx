export default function Difficulty({ value, size = 6 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" title={`Difficulty ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`rounded-full ${i <= value ? "bg-foreground/60" : "bg-line"}`} style={{ width: size, height: size }} />
      ))}
    </span>
  );
}
