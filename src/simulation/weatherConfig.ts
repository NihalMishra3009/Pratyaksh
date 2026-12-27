export type WeatherMode =
  | 'CLEAR_WINTER'
  | 'SUMMER_HAZE'
  | 'COASTAL_FOG'
  | 'POST_MONSOON_SQUALL'
  | 'SW_MONSOON'
  | 'CYCLONE_ALERT';

export type ImdAlertLevel = 'GREEN' | 'YELLOW' | 'ORANGE' | 'RED';

export interface WeatherPreset {
  id: WeatherMode;
  label: string;
  shortLabel: string;
  season: string;
  icon: string;
  tempC: number;
  humidityPct: number;
  windKnots: number;
  windDirDeg: number;
  rainMmHr: number;
  visibilityKm: number;
  imdAlert: ImdAlertLevel;
  imdBulletin: string;
  advisory: string;
  // Visual atmosphere & shader tuning
  cloudCoverage: number;
  cloudDarkness: number;
  rainIntensity: number;
  fogDensityDay: number;
  fogDensityNight: number;
  fogDayColor: string;
  fogNightColor: string;
  skyZenithDay: string;
  skyMidDay: string;
  skyHorizonDay: string;
  skyZenithNight: string;
  skyMidNight: string;
  skyHorizonNight: string;
  sunIntensity: number;
  sunColor: string;
  ambientIntensity: number;
  wetRoadFactor: number;
  waveDistortion: number;
  waveSpeedMult: number;
  seaDeepDay: string;
  seaShallowDay: string;
  lowVisibilityLights: boolean;
  mistActive: boolean;
  lightningGapSec: number;
  hideBirds: boolean;
  // Optional operational impact when weatherAffectsOps === true
  shipSpeedMult: number;
  craneSpeedMult: number;
  roadSpeedMult: number;
  extraBrakeHeadway: number;
  swellRollRad: number;
  craneHold: boolean;
  dockHold: boolean;
}

export const WEATHER_MODE_ORDER: WeatherMode[] = [
  'CLEAR_WINTER',
  'SUMMER_HAZE',
  'COASTAL_FOG',
  'POST_MONSOON_SQUALL',
  'SW_MONSOON',
  'CYCLONE_ALERT',
];

export const WEATHER_PRESETS: Record<WeatherMode, WeatherPreset> = {
  CLEAR_WINTER: {
    id: 'CLEAR_WINTER',
    label: 'Clear Konkan Winter',
    shortLabel: 'Clear',
    season: 'Dec–Feb · Fair',
    icon: '☀️',
    tempC: 26,
    humidityPct: 60,
    windKnots: 8,
    windDirDeg: 315,
    rainMmHr: 0,
    visibilityKm: 12.0,
    imdAlert: 'GREEN',
    imdBulletin: 'IMD RMC Mumbai: Fair Konkan winter skies over Nhava Sheva (8 kn NW). Full port operations.',
    advisory: 'Nominal visibility (12 km) · Dry quay & arterial roads',
    cloudCoverage: 0.28,
    cloudDarkness: 0.04,
    rainIntensity: 0,
    fogDensityDay: 0.00068,
    fogDensityNight: 0.00090,
    fogDayColor: '#bed6e6',
    fogNightColor: '#102036',
    skyZenithDay: '#1c4f8a',
    skyMidDay: '#568ec2',
    skyHorizonDay: '#bed6e6',
    skyZenithNight: '#040a18',
    skyMidNight: '#091830',
    skyHorizonNight: '#102036',
    sunIntensity: 2.8,
    sunColor: '#fff0d4',
    ambientIntensity: 0.92,
    wetRoadFactor: 0,
    waveDistortion: 0.85,
    waveSpeedMult: 0.88,
    seaDeepDay: '#072233',
    seaShallowDay: '#0f5269',
    lowVisibilityLights: false,
    mistActive: false,
    lightningGapSec: 0,
    hideBirds: false,
    shipSpeedMult: 1.0,
    craneSpeedMult: 1.0,
    roadSpeedMult: 1.0,
    extraBrakeHeadway: 0,
    swellRollRad: 0.004,
    craneHold: false,
    dockHold: false,
  },
  SUMMER_HAZE: {
    id: 'SUMMER_HAZE',
    label: 'Warm Summer Haze',
    shortLabel: 'Haze',
    season: 'Mar–May · Pre-Monsoon',
    icon: '🌤',
    tempC: 34,
    humidityPct: 67,
    windKnots: 11,
    windDirDeg: 280,
    rainMmHr: 0,
    visibilityKm: 6.5,
    imdAlert: 'YELLOW',
    imdBulletin: 'IMD RMC Mumbai: Warm pre-monsoon coastal heat haze over Uran & Sahyadri ridge (34°C).',
    advisory: 'Horizon particulate haze (6.5 km) · Dry tarmac',
    cloudCoverage: 0.35,
    cloudDarkness: 0.10,
    rainIntensity: 0,
    fogDensityDay: 0.00175,
    fogDensityNight: 0.00150,
    fogDayColor: '#d9ceb8',
    fogNightColor: '#141e30',
    skyZenithDay: '#356396',
    skyMidDay: '#8aa6c2',
    skyHorizonDay: '#d9ceb8',
    skyZenithNight: '#060c1c',
    skyMidNight: '#0f1c32',
    skyHorizonNight: '#141e30',
    sunIntensity: 2.55,
    sunColor: '#ffe7bf',
    ambientIntensity: 0.96,
    wetRoadFactor: 0,
    waveDistortion: 1.0,
    waveSpeedMult: 1.0,
    seaDeepDay: '#09283a',
    seaShallowDay: '#15596d',
    lowVisibilityLights: false,
    mistActive: false,
    lightningGapSec: 0,
    hideBirds: false,
    shipSpeedMult: 1.0,
    craneSpeedMult: 0.96,
    roadSpeedMult: 0.98,
    extraBrakeHeadway: 0,
    swellRollRad: 0.005,
    craneHold: false,
    dockHold: false,
  },
  COASTAL_FOG: {
    id: 'COASTAL_FOG',
    label: 'Mumbai Harbour Mist',
    shortLabel: 'Fog/Mist',
    season: 'Morning Radiation Fog',
    icon: '🌫️',
    tempC: 20,
    humidityPct: 88,
    windKnots: 5,
    windDirDeg: 340,
    rainMmHr: 0,
    visibilityKm: 1.2,
    imdAlert: 'YELLOW',
    imdBulletin: 'IMD YELLOW WATCH: Dense Mumbai Harbour advection fog (1.2 km vis). Pilot navigation lights ON.',
    advisory: 'Low visibility · Beacons & vehicle headlights auto-enabled',
    cloudCoverage: 0.56,
    cloudDarkness: 0.22,
    rainIntensity: 0,
    fogDensityDay: 0.0038,
    fogDensityNight: 0.0042,
    fogDayColor: '#b9cadb',
    fogNightColor: '#122036',
    skyZenithDay: '#6884a2',
    skyMidDay: '#9cb2c8',
    skyHorizonDay: '#b9cadb',
    skyZenithNight: '#091224',
    skyMidNight: '#112038',
    skyHorizonNight: '#122036',
    sunIntensity: 1.55,
    sunColor: '#e2ecfa',
    ambientIntensity: 0.85,
    wetRoadFactor: 0.24,
    waveDistortion: 0.65,
    waveSpeedMult: 0.68,
    seaDeepDay: '#0e2d40',
    seaShallowDay: '#20596c',
    lowVisibilityLights: true,
    mistActive: true,
    lightningGapSec: 0,
    hideBirds: false,
    shipSpeedMult: 0.85,
    craneSpeedMult: 0.90,
    roadSpeedMult: 0.86,
    extraBrakeHeadway: 0.6,
    swellRollRad: 0.003,
    craneHold: false,
    dockHold: false,
  },
  POST_MONSOON_SQUALL: {
    id: 'POST_MONSOON_SQUALL',
    label: 'Post-Monsoon Squall',
    shortLabel: 'Squall',
    season: 'Oct–Nov · Retreating',
    icon: '🌦️',
    tempC: 30,
    humidityPct: 78,
    windKnots: 18,
    windDirDeg: 225,
    rainMmHr: 14,
    visibilityKm: 5.0,
    imdAlert: 'ORANGE',
    imdBulletin: 'IMD Squall Advisory: Scattered convective rain (14 mm/h) with 18 kn gusts over Elephanta Channel.',
    advisory: 'Wet pavements · Moderate swell & distant thunderclouds',
    cloudCoverage: 0.74,
    cloudDarkness: 0.52,
    rainIntensity: 0.42,
    fogDensityDay: 0.00165,
    fogDensityNight: 0.00195,
    fogDayColor: '#8fa3b8',
    fogNightColor: '#0c182c',
    skyZenithDay: '#2d4664',
    skyMidDay: '#5f7894',
    skyHorizonDay: '#8fa3b8',
    skyZenithNight: '#040a17',
    skyMidNight: '#0a1528',
    skyHorizonNight: '#0c182c',
    sunIntensity: 1.45,
    sunColor: '#dce6f2',
    ambientIntensity: 0.78,
    wetRoadFactor: 0.72,
    waveDistortion: 1.38,
    waveSpeedMult: 1.35,
    seaDeepDay: '#072434',
    seaShallowDay: '#114a5c',
    lowVisibilityLights: false,
    mistActive: false,
    lightningGapSec: 18.0,
    hideBirds: false,
    shipSpeedMult: 0.90,
    craneSpeedMult: 0.92,
    roadSpeedMult: 0.88,
    extraBrakeHeadway: 0.65,
    swellRollRad: 0.011,
    craneHold: false,
    dockHold: false,
  },
  SW_MONSOON: {
    id: 'SW_MONSOON',
    label: 'SW Monsoon Heavy Rain',
    shortLabel: 'Monsoon',
    season: 'Jun–Sep · Konkan Wet',
    icon: '🌧️',
    tempC: 27,
    humidityPct: 84,
    windKnots: 26,
    windDirDeg: 245,
    rainMmHr: 42,
    visibilityKm: 2.5,
    imdAlert: 'ORANGE',
    imdBulletin: 'IMD ORANGE ALERT: Active SW Monsoon downpour (42 mm/h, 26 kn SW) — reduced vessel & ITV speeds.',
    advisory: 'Heavy rain & +2.5m wet braking gap · Swell ±0.018 rad',
    cloudCoverage: 0.92,
    cloudDarkness: 0.74,
    rainIntensity: 0.85,
    fogDensityDay: 0.00245,
    fogDensityNight: 0.00285,
    fogDayColor: '#6b7d91',
    fogNightColor: '#0a1424',
    skyZenithDay: '#243245',
    skyMidDay: '#46576c',
    skyHorizonDay: '#6b7d91',
    skyZenithNight: '#030712',
    skyMidNight: '#08101f',
    skyHorizonNight: '#0a1424',
    sunIntensity: 0.92,
    sunColor: '#c2d0e0',
    ambientIntensity: 0.68,
    wetRoadFactor: 0.95,
    waveDistortion: 1.9,
    waveSpeedMult: 1.75,
    seaDeepDay: '#0a2633',
    seaShallowDay: '#184452',
    lowVisibilityLights: true,
    mistActive: true,
    lightningGapSec: 12.0,
    hideBirds: true,
    shipSpeedMult: 0.75,
    craneSpeedMult: 0.85,
    roadSpeedMult: 0.80,
    extraBrakeHeadway: 1.25,
    swellRollRad: 0.018,
    craneHold: false,
    dockHold: false,
  },
  CYCLONE_ALERT: {
    id: 'CYCLONE_ALERT',
    label: 'Arabian Sea Cyclone Alert',
    shortLabel: 'Cyclone',
    season: 'Severe Storm · IMD Red',
    icon: '⛈️',
    tempC: 25,
    humidityPct: 94,
    windKnots: 44,
    windDirDeg: 255,
    rainMmHr: 85,
    visibilityKm: 0.8,
    imdAlert: 'RED',
    imdBulletin: 'IMD RED CYCLONE WARNING: 44 kn Arabian Sea gales (85 mm/h). Cranes locked in STORM HOLD; berthing suspended.',
    advisory: 'Cranes parked STORM HOLD · New docking held · 55% road speed',
    cloudCoverage: 1.0,
    cloudDarkness: 0.92,
    rainIntensity: 1.0,
    fogDensityDay: 0.0035,
    fogDensityNight: 0.0040,
    fogDayColor: '#435163',
    fogNightColor: '#070e1a',
    skyZenithDay: '#161f2b',
    skyMidDay: '#2c394a',
    skyHorizonDay: '#435163',
    skyZenithNight: '#02050c',
    skyMidNight: '#050b16',
    skyHorizonNight: '#070e1a',
    sunIntensity: 0.60,
    sunColor: '#9fb0c7',
    ambientIntensity: 0.56,
    wetRoadFactor: 1.0,
    waveDistortion: 2.55,
    waveSpeedMult: 2.35,
    seaDeepDay: '#061a24',
    seaShallowDay: '#123642',
    lowVisibilityLights: true,
    mistActive: true,
    lightningGapSec: 5.5,
    hideBirds: true,
    shipSpeedMult: 0.55,
    craneSpeedMult: 0.0,
    roadSpeedMult: 0.55,
    extraBrakeHeadway: 1.85,
    swellRollRad: 0.028,
    craneHold: true,
    dockHold: true,
  },
};

export const IMD_BADGE_STYLES: Record<ImdAlertLevel, string> = {
  GREEN: 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200',
  YELLOW: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
  ORANGE: 'border-orange-400/55 bg-orange-500/25 text-orange-200',
  RED: 'border-rose-500/65 bg-rose-600/30 text-rose-100',
};
