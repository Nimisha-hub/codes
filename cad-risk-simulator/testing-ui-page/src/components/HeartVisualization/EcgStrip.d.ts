type EcgSync = {
  current: {
    cycles: number;
    ecg?: {
      st: number;
      t: number;
      amp: number;
    };
  };
};

declare const EcgStrip: import('react').ComponentType<{
  sync: EcgSync;
  color?: string;
  samples?: number[];
}>;
export default EcgStrip;
