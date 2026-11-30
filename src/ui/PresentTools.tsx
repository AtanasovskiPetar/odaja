// The Present mode's buttons beside "Exit presentation": the photo camera
// (eye level, vertical lines kept vertical) and golden hour (the low, warm
// sun an hour or so before sunset, on the chosen day).
import { daylight } from "../model/sun";
import { useOdaja } from "../store";
import { usePhoto } from "./photoState";
import { SUN_YEAR, useSun } from "./sunState";

const pill =
  "inline-flex items-center gap-2 h-[38px] px-3.5 rounded-full border border-line bg-[var(--glass)] text-ink-2 text-[13px] font-medium shadow-float backdrop-blur-[16px] cursor-pointer transition-colors hover:bg-[var(--glass-solid)] hover:text-ink";

export function PresentTools() {
  const site = useOdaja((s) => s.project?.site);
  const threeD = useOdaja((s) => s.viewMode === "3d");
  const photo = usePhoto((s) => s.photo);
  const day = useSun((s) => s.day);
  const light = site ? daylight(SUN_YEAR, day, site) : null;
  const golden = light ? Math.max(light.sunrise + 60, light.sunset - 70) : null;
  const minutes = useSun((s) => s.minutes);
  const sunOn = useSun((s) => s.on);
  const atGolden = golden !== null && sunOn && Math.abs(minutes - golden) < 2;
  if (!threeD) return null;
  return (
    <div className="absolute z-10 flex gap-2" style={{ top: "max(20px, env(safe-area-inset-top))", left: "max(20px, env(safe-area-inset-left))" }}>
      <button
        type="button"
        className={`${pill} ${photo ? "!bg-ink !text-paper !border-ink" : ""}`}
        aria-pressed={photo}
        title="Eye-level camera with straight vertical lines, as in architectural photos"
        onClick={() => usePhoto.getState().setPhoto(!photo)}
      >
        Photo camera
      </button>
      {golden !== null && (
        <button
          type="button"
          className={`${pill} ${atGolden ? "!bg-ink !text-paper !border-ink" : ""}`}
          aria-pressed={atGolden}
          title="The warm, low sun about an hour before sunset"
          onClick={() => {
            const sun = useSun.getState();
            if (!sun.on) sun.setOn(true);
            sun.setPanel(false);
            sun.setPlaying(false);
            sun.setMinutes(golden);
          }}
        >
          Golden hour
        </button>
      )}
    </div>
  );
}
