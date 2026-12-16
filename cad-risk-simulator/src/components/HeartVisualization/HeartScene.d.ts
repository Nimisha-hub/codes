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
    ecg: {
      st: number;
      t: number;
      amp: number;
    };
  };
  stop: 'full' | 'cardio' | 'heart' | 'narrowing';
  heartRate: number;
  miConfirmed: boolean;
  sync: HeartSceneSync;
}>;
export default HeartScene;
