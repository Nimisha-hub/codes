type HeartSceneSync = {
  current: {
    cycles: number;
    phase: number;
    beat: number;
    atrial: number;
    stenosis: number;
    ecg?: {
      st: number;
      t: number;
      amp: number;
    };
  };
};

declare const HeartScene: import('react').ComponentType<{
  levelConfig: {
    stenosis: number;
    plaque: boolean;
    tint: number;
    occlusion: number;
    infarct: number;
    arrest: number;
    hrFactor: number;
    /** leave out the "% narrowed" label (the patient's narrowing is not known) */
    hideNarrowing?: boolean;
    ecg: {
      st: number;
      t: number;
      amp: number;
    };
  };
  stop: 'full' | 'cardio' | 'heart' | 'narrowing' | 'head' | 'chest' | 'abdomen' | 'legs' | 'legInside' | 'wall';
  heartRate: number;
  miConfirmed: boolean;
  sync: HeartSceneSync;
  /** click-to-zoom, panning and zoom buttons */
  explore?: boolean;
  focus?: { point: import('three').Vector3; dist?: number } | null;
  onPick?: (part: { point: import('three').Vector3; name: string; artery: string; leg?: boolean }) => void;
  /** level of the example leg plaque */
  leg?: object;
}>;
export default HeartScene;
