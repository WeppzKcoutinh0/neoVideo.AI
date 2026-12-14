export function NeonBackground() {
  const streaks = [
    { top: "12%", c: "#22e4ff", d: "11s", delay: "0s" },
    { top: "34%", c: "#b14dff", d: "14s", delay: "3s" },
    { top: "58%", c: "#22e4ff", d: "12s", delay: "6s" },
    { top: "80%", c: "#ff5fd2", d: "16s", delay: "1.5s" },
  ];
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 grid-bg" />
      <div className="orb orb-a left-[-10%] top-[-10%] h-[55vmax] w-[55vmax] bg-[radial-gradient(circle,#22e4ff_0%,transparent_60%)]" />
      <div className="orb orb-b right-[-15%] top-[20%] h-[60vmax] w-[60vmax] bg-[radial-gradient(circle,#7b3dff_0%,transparent_60%)]" />
      <div className="orb orb-c bottom-[-20%] left-[10%] h-[50vmax] w-[50vmax] bg-[radial-gradient(circle,#ff2e88_0%,transparent_62%)] opacity-30" />
      {streaks.map((s, i) => (
        <span
          key={i}
          className="streak"
          style={{ top: s.top, ["--c" as string]: s.c, ["--d" as string]: s.d, ["--delay" as string]: s.delay }}
        />
      ))}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,#030409_100%)]" />
    </div>
  );
}
