import * as THREE from 'three';
import {
  FloorPlan,
  FoundationItem,
  FoundationKind,
  FurnitureItem,
  FurnitureKind,
  getPlanLevels,
  MepHostSurface,
  MepPoint,
  MepRun,
  MepSystem,
  RoofItem,
  RoofKind,
} from '../types/plan';
import { TextureLibrary } from './textures';
import { computePlanBounds, uid, wallLength } from '../utils/geometry';

export const ROOF_DEFS: Record<
  RoofKind,
  {
    name: string;
    desc: string;
    defaultSlopeDeg: number;
    defaultOverhang: number;
    defaultParapet: number;
    primaryColor: string;
    secondaryColor: string;
  }
> = {
  flat_concrete: {
    name: 'Mái sàn bê tông (Mái bằng)',
    desc: 'Bản BTCT chống thấm kèm gờ chắn mái parapet & phễu thu nước.',
    defaultSlopeDeg: 0,
    defaultOverhang: 0.35,
    defaultParapet: 0.45,
    primaryColor: '#C8CCD0',
    secondaryColor: '#525A64',
  },
  tile_gable: {
    name: 'Mái ngói 2 dốc (Chữ A)',
    desc: 'Mái ngói truyền thống 2 mái đối xứng có úp nóc và thu hồi tam giác.',
    defaultSlopeDeg: 28,
    defaultOverhang: 0.7,
    defaultParapet: 0,
    primaryColor: '#9E3E2E',
    secondaryColor: '#5E241B',
  },
  tile_hip: {
    name: 'Mái ngói 4 dốc (Mái Nhật/Thái)',
    desc: 'Bốn mặt mái vát dốc mềm mại sang trọng cho biệt thự và nhà phố.',
    defaultSlopeDeg: 24,
    defaultOverhang: 0.85,
    defaultParapet: 0,
    primaryColor: '#3A4A5B',
    secondaryColor: '#25313E',
  },
  metal_shed: {
    name: 'Mái tôn 1 dốc',
    desc: 'Tôn sóng lạnh mạ màu 1 mái dốc kèm xà gồ thép hộp bên dưới.',
    defaultSlopeDeg: 10,
    defaultOverhang: 0.55,
    defaultParapet: 0,
    primaryColor: '#4E6E8A',
    secondaryColor: '#2E3945',
  },
  metal_gable: {
    name: 'Mái tôn 2 dốc',
    desc: 'Mái tôn sóng 2 phía cân đối có xà gồ và nóc úp tôn.',
    defaultSlopeDeg: 15,
    defaultOverhang: 0.6,
    defaultParapet: 0,
    primaryColor: '#6C3D39',
    secondaryColor: '#374151',
  },
};

export const FOUNDATION_DEFS: Record<
  FoundationKind,
  {
    name: string;
    short: string;
    desc: string;
    width: number;
    depth: number;
    height: number;
    excavationDepth: number;
    isLinear: boolean;
  }
> = {
  isolated_pad: {
    name: 'Móng đơn (Đế chóp cụt)',
    short: 'Móng đơn',
    desc: 'Móng bê tông cốt thép dưới từng cột chịu lực kèm cổ cột.',
    width: 1.4,
    depth: 1.4,
    height: 0.45,
    excavationDepth: 1.4,
    isLinear: false,
  },
  strip_footing: {
    name: 'Móng băng chạy dài',
    short: 'Móng băng',
    desc: 'Dải móng liên tục dưới tường chịu lực, tải trọng đều.',
    width: 0.9,
    depth: 0.9,
    height: 0.4,
    excavationDepth: 1.25,
    isLinear: true,
  },
  raft_slab: {
    name: 'Móng bè toàn khối',
    short: 'Móng bè',
    desc: 'Bản bê tông cốt thép nguyên khối trải rộng dưới nền đất yếu.',
    width: 6.0,
    depth: 6.0,
    height: 0.42,
    excavationDepth: 1.0,
    isLinear: false,
  },
  pile_cap: {
    name: 'Đài cọc & 4 cọc ép',
    short: 'Đài cọc',
    desc: 'Hệ đài bê tông kèm 4 cọc BTCT xuyên sâu cho nhà nhiều tầng.',
    width: 1.5,
    depth: 1.5,
    height: 0.65,
    excavationDepth: 1.8,
    isLinear: false,
  },
  grade_beam: {
    name: 'Đà kiềng / Giằng móng',
    short: 'Đà kiềng',
    desc: 'Dầm bê tông liên kết các cột/móng ở cao độ cốt ±0.000.',
    width: 0.25,
    depth: 0.25,
    height: 0.4,
    excavationDepth: 0.45,
    isLinear: true,
  },
};

export const MEP_SYSTEM_DEFS: Record<
  MepSystem,
  {
    name: string;
    short: string;
    color: string;
    defaultDiameterMm: number;
    defaultElevation: number;
    desc: string;
    isDrain?: boolean;
  }
> = {
  elec_power: {
    name: 'Điện ổ cắm / Nguồn',
    short: 'Điện nguồn',
    color: '#F59E0B',
    defaultDiameterMm: 25,
    defaultElevation: 0.35,
    desc: 'Ống luồn PVC/dây cấp nguồn ổ cắm 2.5–4mm².',
  },
  elec_light: {
    name: 'Điện chiếu sáng',
    short: 'Chiếu sáng',
    color: '#F97316',
    defaultDiameterMm: 20,
    defaultElevation: 2.78,
    desc: 'Dây chiếu sáng âm trần nối từ CB/công tắc tới đèn.',
  },
  elec_ac: {
    name: 'Điện điều hòa / Mạng',
    short: 'ĐH / Data',
    color: '#8B5CF6',
    defaultDiameterMm: 32,
    defaultElevation: 2.55,
    desc: 'Đường nguồn công suất lớn & ống đồng/dây mạng.',
  },
  water_cold: {
    name: 'Ống cấp nước lạnh',
    short: 'Cấp lạnh',
    color: '#0284C7',
    defaultDiameterMm: 32,
    defaultElevation: 0.45,
    desc: 'Ống PPR/uPVC xanh cấp nước sinh hoạt tới thiết bị.',
  },
  water_hot: {
    name: 'Ống cấp nước nóng',
    short: 'Cấp nóng',
    color: '#DC2626',
    defaultDiameterMm: 25,
    defaultElevation: 0.6,
    desc: 'Ống PPR chịu nhiệt dẫn nước từ NLMT/bình nóng lạnh.',
  },
  drain_waste: {
    name: 'Ống thoát nước thải',
    short: 'Thoát thải',
    color: '#4B5563',
    defaultDiameterMm: 110,
    defaultElevation: -0.2,
    desc: 'Ống thoát xí / sàn độ dốc 1–2% dẫn về bể phốt.',
    isDrain: true,
  },
  drain_rain: {
    name: 'Ống thoát nước mưa',
    short: 'Thoát mưa',
    color: '#0D9488',
    defaultDiameterMm: 90,
    defaultElevation: 2.8,
    desc: 'Ống thu nước mưa từ mái / seno xuống hố ga ngoài.',
    isDrain: true,
  },
};

export const MEP_HOST_DEFS: Record<
  MepHostSurface,
  {
    label: string;
    short: string;
    desc: string;
    defaultElev: (levelHeight: number, sys: MepSystem) => number;
  }
> = {
  floor: {
    label: 'Sàn (âm sàn)',
    short: 'Sàn',
    desc: 'Ống thoát nước, cáp nguồn âm sàn dưới lớp hoàn thiện.',
    defaultElev: (_h, sys) => (sys === 'drain_waste' || sys === 'drain_rain' ? -0.18 : 0.06),
  },
  wall: {
    label: 'Vách / Tường',
    short: 'Vách',
    desc: 'Ống cấp nước âm tường, dây ổ cắm & công tắc dọc theo tường.',
    defaultElev: (_h, sys) => (sys === 'elec_power' ? 0.4 : sys === 'elec_light' ? 1.25 : sys === 'elec_ac' ? 2.4 : 0.55),
  },
  ceiling: {
    label: 'Trần (âm trần)',
    short: 'Trần',
    desc: 'Dây chiếu sáng, ống thoát mưa, đường điện chính trên trần.',
    defaultElev: (h, _sys) => Math.max(2.1, Math.round((h - 0.18) * 100) / 100),
  },
};

export const MEP_QUICK_DEVICES: Array<{
  kind: FurnitureKind;
  name: string;
  role: 'source' | 'terminal';
  system: MepSystem;
  host: MepHostSurface;
}> = [
  { kind: 'electrical_panel', name: 'Tủ điện tổng', role: 'source', system: 'elec_power', host: 'wall' },
  { kind: 'mep_water_pump', name: 'Bơm / Đồng hồ nước', role: 'source', system: 'water_cold', host: 'floor' },
  { kind: 'mep_drain_pit', name: 'Hố ga thoát', role: 'source', system: 'drain_waste', host: 'floor' },
  { kind: 'mep_outlet', name: 'Ổ cắm đôi', role: 'terminal', system: 'elec_power', host: 'wall' },
  { kind: 'mep_switch', name: 'Công tắc đèn', role: 'terminal', system: 'elec_light', host: 'wall' },
  { kind: 'pendant_light', name: 'Đèn trần', role: 'terminal', system: 'elec_light', host: 'ceiling' },
  { kind: 'mep_faucet', name: 'Vòi nước / Đầu chờ', role: 'terminal', system: 'water_cold', host: 'wall' },
  { kind: 'mep_floor_drain', name: 'Phễu thu sàn', role: 'terminal', system: 'drain_waste', host: 'floor' },
];

/** Builds a clean orthogonal 3D pipe/wire path from a source device to a terminal device */
export function autoRouteMepPath(
  from: FurnitureItem,
  to: FurnitureItem,
  system: MepSystem,
  hostSurface: MepHostSurface,
  levelHeight: number
): MepRun {
  const def = MEP_SYSTEM_DEFS[system];
  const runElev = MEP_HOST_DEFS[hostSurface].defaultElev(levelHeight, system);
  const startElev = from.kind === 'mep_drain_pit' ? -0.22 : from.elevation + Math.min(0.45, from.height * 0.5);
  const endElev = to.kind === 'mep_floor_drain' ? -0.18 : to.elevation + Math.min(0.35, to.height * 0.45);
  const points: MepPoint[] = [
    { x: from.x, y: from.y, elevation: startElev },
    { x: from.x, y: from.y, elevation: runElev },
    { x: to.x, y: from.y, elevation: runElev },
    { x: to.x, y: to.y, elevation: runElev },
    { x: to.x, y: to.y, elevation: endElev },
  ];
  // Deduplicate adjacent identical XYZ points
  const cleaned = points.filter((p, i) => {
    if (i === 0) return true;
    const prev = points[i - 1];
    return Math.hypot(p.x - prev.x, p.y - prev.y, p.elevation - prev.elevation) > 0.03;
  });
  return {
    id: uid('mep'),
    name: `${def.short}: ${from.name} → ${to.name}`,
    system,
    hostSurface,
    points: cleaned,
    diameterMm: def.defaultDiameterMm,
    level: from.level ?? 0,
  };
}

/** Generates a sensible foundation & excavation plan from Level 0 walls & columns */
export function generateAutoFoundations(plan: FloorPlan): FoundationItem[] {
  const items: FoundationItem[] = [];
  const level0Walls = plan.walls.filter((w) => (w.level ?? 0) === 0 && !w.isFence && !w.isPartition);

  for (const w of level0Walls) {
    if (wallLength(w) < 0.35) continue;
    items.push({
      id: uid('fd'),
      name: 'Móng băng tường chịu lực',
      kind: 'strip_footing',
      x: w.x1,
      y: w.y1,
      x2: w.x2,
      y2: w.y2,
      width: 0.85,
      depth: 0.85,
      height: 0.42,
      excavationDepth: 1.25,
      rotation: 0,
      concreteColor: '#9CA3AF',
    });
    items.push({
      id: uid('fd'),
      name: 'Đà kiềng ±0.000',
      kind: 'grade_beam',
      x: w.x1,
      y: w.y1,
      x2: w.x2,
      y2: w.y2,
      width: Math.max(0.2, w.thickness + 0.04),
      depth: 0.22,
      height: 0.38,
      excavationDepth: 0.42,
      rotation: 0,
      concreteColor: '#B4BAC2',
    });
  }

  // Unique corner endpoints + placed columns get isolated pad footings
  const padPts: Array<{ x: number; y: number }> = [];
  const addUnique = (x: number, y: number) => {
    if (padPts.some((p) => Math.hypot(p.x - x, p.y - y) < 0.45)) return;
    padPts.push({ x, y });
  };
  for (const w of level0Walls) {
    addUnique(w.x1, w.y1);
    addUnique(w.x2, w.y2);
  }
  for (const f of plan.furniture) {
    if ((f.level ?? 0) === 0 && (f.kind === 'column' || f.kind === 'column_round')) {
      addUnique(f.x, f.y);
    }
  }
  for (const pt of padPts) {
    items.push({
      id: uid('fd'),
      name: 'Móng đơn giao trục',
      kind: 'isolated_pad',
      x: pt.x,
      y: pt.y,
      width: 1.35,
      depth: 1.35,
      height: 0.45,
      excavationDepth: 1.45,
      rotation: 0,
      concreteColor: '#8E96A0',
    });
  }

  return items;
}

/** Generates a full roof matching the house footprint & top floor elevation */
export function generateAutoRoof(plan: FloorPlan, kind: RoofKind = 'tile_hip'): RoofItem {
  const levels = getPlanLevels(plan);
  const topLv = levels[levels.length - 1];
  const topElev = topLv ? topLv.elevation + topLv.height : plan.settings.defaultWallHeight || 3.0;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  const topWalls = plan.walls.filter((w) => !w.isFence);
  for (const w of topWalls) {
    expand(w.x1, w.y1);
    expand(w.x2, w.y2);
  }
  for (const r of plan.rooms) {
    expand(r.x, r.y);
    expand(r.x + r.width, r.y + r.depth);
  }
  if (!Number.isFinite(minX)) {
    const b = computePlanBounds(plan);
    minX = b.minX;
    minY = b.minY;
    maxX = b.maxX;
    maxY = b.maxY;
  }
  const def = ROOF_DEFS[kind];
  return {
    id: uid('rf'),
    name: def.name,
    kind,
    x: Math.round(((minX + maxX) / 2) * 100) / 100,
    y: Math.round(((minY + maxY) / 2) * 100) / 100,
    width: Math.max(2, Math.round((maxX - minX) * 100) / 100),
    depth: Math.max(2, Math.round((maxY - minY) * 100) / 100),
    rotation: 0,
    elevation: topElev,
    slopeDeg: def.defaultSlopeDeg,
    overhang: def.defaultOverhang,
    parapetHeight: def.defaultParapet,
    primaryColor: def.primaryColor,
    secondaryColor: def.secondaryColor,
    level: topLv ? topLv.index : 0,
  };
}

/** Quantity takeoff summary for MEP runs, foundations, and roofs */
export function computeEngineeringTakeoff(plan: FloorPlan) {
  const mepBySystem: Record<string, { meters: number; elbows: number }> = {};
  for (const run of plan.mepRuns || []) {
    let len = 0;
    for (let i = 1; i < run.points.length; i++) {
      const a = run.points[i - 1];
      const b = run.points[i];
      len += Math.hypot(b.x - a.x, b.y - a.y, b.elevation - a.elevation);
    }
    const elbows = Math.max(0, run.points.length - 2);
    if (!mepBySystem[run.system]) mepBySystem[run.system] = { meters: 0, elbows: 0 };
    mepBySystem[run.system].meters += len;
    mepBySystem[run.system].elbows += elbows;
  }

  let concreteM3 = 0;
  let excavationM3 = 0;
  for (const f of plan.foundations || []) {
    if ((f.kind === 'strip_footing' || f.kind === 'grade_beam') && f.x2 !== undefined && f.y2 !== undefined) {
      const len = Math.hypot(f.x2 - f.x, f.y2 - f.y);
      concreteM3 += len * f.width * f.height;
      if (f.kind === 'strip_footing') excavationM3 += len * (f.width + 0.5) * f.excavationDepth;
    } else if (f.kind === 'raft_slab') {
      concreteM3 += f.width * f.depth * f.height;
      excavationM3 += f.width * f.depth * f.excavationDepth;
    } else {
      concreteM3 += f.width * f.depth * f.height * 0.85;
      excavationM3 += (f.width + 0.6) * (f.depth + 0.6) * f.excavationDepth;
    }
  }

  let roofAreaM2 = 0;
  for (const rf of plan.roofs || []) {
    const w = rf.width + rf.overhang * 2;
    const d = rf.depth + rf.overhang * 2;
    const cosSlope = Math.max(0.5, Math.cos((rf.slopeDeg * Math.PI) / 180));
    roofAreaM2 += (w * d) / cosSlope;
  }

  return { mepBySystem, concreteM3, excavationM3, roofAreaM2 };
}

/** Build realistic 3D roof geometry */
export function buildRoofMesh(
  rf: RoofItem,
  texLib: TextureLibrary,
  isSelected: boolean,
  clayMode: boolean
): THREE.Group {
  const g = new THREE.Group();
  const W = rf.width + rf.overhang * 2;
  const D = rf.depth + rf.overhang * 2;
  const slopeRad = (Math.max(0, Math.min(52, rf.slopeDeg)) * Math.PI) / 180;
  const rise = Math.max(0.18, Math.tan(slopeRad) * (Math.min(W, D) * 0.5));

  const primHex = clayMode ? '#ECEAE6' : rf.primaryColor;
  const secHex = clayMode ? '#D1CEC8' : rf.secondaryColor;

  if (rf.kind === 'flat_concrete') {
    const slabMat = new THREE.MeshStandardMaterial({
      color: primHex,
      map: clayMode ? null : texLib.getWallTexture('concrete', primHex, W / 2, D / 2),
      roughness: 0.82,
    });
    const parMat = new THREE.MeshStandardMaterial({ color: secHex, roughness: 0.78 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 0.22, D), slabMat);
    slab.position.y = 0.11;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    const ph = Math.max(0.12, rf.parapetHeight || 0.45);
    const pt = 0.18;
    const parts: Array<[number, number, number, number, number]> = [
      [W, ph, pt, 0, -D / 2 + pt / 2],
      [W, ph, pt, 0, D / 2 - pt / 2],
      [pt, ph, D - pt * 2, -W / 2 + pt / 2, 0],
      [pt, ph, D - pt * 2, W / 2 - pt / 2, 0],
    ];
    for (const [pw, phv, pd, px, pz] of parts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, phv, pd), parMat);
      m.position.set(px, 0.22 + phv / 2, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    // Coping cap trim
    const drain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16),
      new THREE.MeshStandardMaterial({ color: '#2B313A', metalness: 0.7, roughness: 0.35 })
    );
    drain.position.set(W * 0.35, 0.23, D * 0.35);
    g.add(drain);
  } else if (rf.kind === 'tile_gable') {
    const roofTex = clayMode ? null : texLib.getRoofTileTexture(primHex, Math.max(2, Math.round(W * 1.4)), Math.max(2, Math.round(D * 1.2)));
    const tileMat = new THREE.MeshStandardMaterial({ color: roofTex ? '#ffffff' : primHex, map: roofTex, roughness: 0.68 });
    const trimMat = new THREE.MeshStandardMaterial({ color: secHex, roughness: 0.6 });
    const gableWallMat = new THREE.MeshStandardMaterial({ color: '#EAE6DF', roughness: 0.9 });

    const hw = W / 2;
    const hd = D / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hd, 0);
    shape.lineTo(0, rise);
    shape.lineTo(hd, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);
    geo.translate(-hw, 0, 0);
    const body = new THREE.Mesh(geo, [gableWallMat, tileMat]);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Ridge beam cap
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, 0.14, 0.22), trimMat);
    ridge.position.set(0, rise + 0.04, 0);
    ridge.castShadow = true;
    g.add(ridge);

    // Eave fascia boards
    for (const sz of [-1, 1]) {
      const slopeLen = Math.hypot(hd, rise);
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.09, slopeLen + 0.12), tileMat);
      sheet.position.set(0, rise * 0.5 + 0.03, sz * hd * 0.5);
      sheet.rotation.x = sz * Math.atan2(rise, hd);
      sheet.castShadow = true;
      sheet.receiveShadow = true;
      g.add(sheet);
    }
  } else if (rf.kind === 'tile_hip') {
    const roofTex = clayMode ? null : texLib.getRoofTileTexture(primHex, Math.max(3, Math.round(W * 1.3)), Math.max(3, Math.round(D * 1.3)));
    const tileMat = new THREE.MeshStandardMaterial({ color: roofTex ? '#ffffff' : primHex, map: roofTex, roughness: 0.66, side: THREE.DoubleSide });
    const trimMat = new THREE.MeshStandardMaterial({ color: secHex, roughness: 0.58 });

    const hw = W / 2;
    const hd = D / 2;
    const ridgeHalf = Math.max(0.05, Math.abs(hw - hd));
    const ridgeAlongX = W >= D;
    const r0: [number, number, number] = ridgeAlongX ? [-ridgeHalf, rise, 0] : [0, rise, -ridgeHalf];
    const r1: [number, number, number] = ridgeAlongX ? [ridgeHalf, rise, 0] : [0, rise, ridgeHalf];
    const c0: [number, number, number] = [-hw, 0, -hd];
    const c1: [number, number, number] = [hw, 0, -hd];
    const c2: [number, number, number] = [hw, 0, hd];
    const c3: [number, number, number] = [-hw, 0, hd];

    const positions: number[] = [];
    const uvs: number[] = [];
    const addTri = (a: number[], b: number[], c: number[]) => {
      positions.push(...a, ...b, ...c);
      uvs.push(a[0] * 0.4, a[2] * 0.4, b[0] * 0.4, b[2] * 0.4, c[0] * 0.4, c[2] * 0.4);
    };
    if (ridgeAlongX) {
      addTri(c0, c1, r1); addTri(c0, r1, r0);
      addTri(c2, c3, r0); addTri(c2, r0, r1);
      addTri(c3, c0, r0);
      addTri(c1, c2, r1);
    } else {
      addTri(c1, c2, r1); addTri(c1, r1, r0);
      addTri(c3, c0, r0); addTri(c3, r0, r1);
      addTri(c0, c1, r0);
      addTri(c2, c3, r1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const hipMesh = new THREE.Mesh(geo, tileMat);
    hipMesh.castShadow = true;
    hipMesh.receiveShadow = true;
    g.add(hipMesh);

    // Soffit underside plate
    const soffit = new THREE.Mesh(new THREE.BoxGeometry(W, 0.08, D), new THREE.MeshStandardMaterial({ color: '#EAE6DF', roughness: 0.88 }));
    soffit.position.y = -0.02;
    g.add(soffit);

    // Ridge bar
    const ridgeBar = ridgeAlongX
      ? new THREE.Mesh(new THREE.BoxGeometry(ridgeHalf * 2 + 0.14, 0.12, 0.18), trimMat)
      : new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, ridgeHalf * 2 + 0.14), trimMat);
    ridgeBar.position.set(0, rise + 0.03, 0);
    g.add(ridgeBar);
  } else {
    // Corrugated metal roofs (metal_shed / metal_gable)
    const metalMat = new THREE.MeshStandardMaterial({
      color: primHex,
      map: clayMode ? null : texLib.getWallTexture('corrugated', primHex, W / 1.8, D / 1.8),
      metalness: clayMode ? 0 : 0.62,
      roughness: clayMode ? 0.9 : 0.36,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: secHex, metalness: 0.55, roughness: 0.45 });

    if (rf.kind === 'metal_shed') {
      const mRise = Math.max(0.2, Math.tan(slopeRad) * D);
      const slopeLen = Math.hypot(D, mRise);
      const angle = Math.atan2(mRise, D);
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, slopeLen), metalMat);
      sheet.position.set(0, mRise * 0.5 + 0.12, 0);
      sheet.rotation.x = angle;
      sheet.castShadow = true;
      sheet.receiveShadow = true;
      g.add(sheet);

      // Purlin steel beams beneath corrugated sheet
      const nPurlin = Math.max(3, Math.floor(D / 1.1));
      for (let i = 0; i <= nPurlin; i++) {
        const f = i / nPurlin - 0.5;
        const p = new THREE.Mesh(new THREE.BoxGeometry(W - 0.15, 0.08, 0.06), steelMat);
        p.position.set(0, mRise * (0.5 - f) + 0.06, f * D);
        g.add(p);
      }
    } else {
      const hd = D / 2;
      const mRise = Math.max(0.25, Math.tan(slopeRad) * hd);
      const slopeLen = Math.hypot(hd, mRise);
      const angle = Math.atan2(mRise, hd);
      for (const sz of [-1, 1]) {
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, slopeLen + 0.08), metalMat);
        sheet.position.set(0, mRise * 0.5 + 0.1, sz * hd * 0.5);
        sheet.rotation.x = sz * angle;
        sheet.castShadow = true;
        sheet.receiveShadow = true;
        g.add(sheet);
      }
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.1, 0.2), steelMat);
      ridge.position.set(0, mRise + 0.13, 0);
      g.add(ridge);
      // Purlins
      for (const f of [-0.35, -0.15, 0.15, 0.35]) {
        const py = mRise * (1 - Math.abs(f * 2)) + 0.04;
        const p = new THREE.Mesh(new THREE.BoxGeometry(W - 0.12, 0.08, 0.06), steelMat);
        p.position.set(0, py, f * D);
        g.add(p);
      }
    }
  }

  if (isSelected) {
    const sel = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.12, 0.08, D + 0.12),
      new THREE.MeshBasicMaterial({ color: '#1E5EFF', wireframe: true })
    );
    sel.position.y = 0.04;
    g.add(sel);
  }

  g.position.set(rf.x, rf.elevation, rf.y);
  g.rotation.y = (-rf.rotation * Math.PI) / 180;
  return g;
}

/** Build 3D concrete foundation components below ground (y <= 0) */
export function buildFoundationMesh(
  item: FoundationItem,
  isSelected: boolean,
  clayMode: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseCol = isSelected ? '#60A5FA' : clayMode ? '#DCD9D3' : item.concreteColor || '#9CA3AF';
  const concMat = new THREE.MeshStandardMaterial({ color: baseCol, roughness: 0.88, metalness: 0.02 });
  const leanMat = new THREE.MeshStandardMaterial({ color: '#B8B09E', roughness: 0.96 });
  const pileMat = new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.85 });

  if ((item.kind === 'strip_footing' || item.kind === 'grade_beam') && item.x2 !== undefined && item.y2 !== undefined) {
    const dx = item.x2 - item.x;
    const dy = item.y2 - item.y;
    const len = Math.max(0.15, Math.hypot(dx, dy));
    const cx = (item.x + item.x2) / 2;
    const cy = (item.y + item.y2) / 2;
    const ang = Math.atan2(dy, dx);

    if (item.kind === 'strip_footing') {
      // Lean concrete blinding under footing
      const lean = new THREE.Mesh(new THREE.BoxGeometry(len + 0.2, 0.1, item.width + 0.2), leanMat);
      lean.position.y = -item.excavationDepth + 0.05;
      g.add(lean);

      // Wide footing base
      const base = new THREE.Mesh(new THREE.BoxGeometry(len, item.height, item.width), concMat);
      base.position.y = -item.excavationDepth + 0.1 + item.height / 2;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      // Foundation stem wall rising up to y = 0
      const stemH = Math.max(0.1, item.excavationDepth - 0.1 - item.height);
      const stem = new THREE.Mesh(new THREE.BoxGeometry(len, stemH, 0.24), concMat);
      stem.position.y = -stemH / 2;
      stem.castShadow = true;
      g.add(stem);
    } else {
      // Grade beam (đà kiềng) at ±0.000
      const beam = new THREE.Mesh(new THREE.BoxGeometry(len, item.height, item.width), concMat);
      beam.position.y = -item.height / 2;
      beam.castShadow = true;
      g.add(beam);
    }

    g.position.set(cx, 0, cy);
    g.rotation.y = -ang;
    return g;
  }

  if (item.kind === 'raft_slab') {
    const lean = new THREE.Mesh(new THREE.BoxGeometry(item.width + 0.3, 0.1, item.depth + 0.3), leanMat);
    lean.position.y = -item.excavationDepth + 0.05;
    g.add(lean);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(item.width, item.height, item.depth), concMat);
    slab.position.y = -item.excavationDepth + 0.1 + item.height / 2;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
  } else if (item.kind === 'isolated_pad' || item.kind === 'pile_cap') {
    const lean = new THREE.Mesh(new THREE.BoxGeometry(item.width + 0.22, 0.1, item.depth + 0.22), leanMat);
    lean.position.y = -item.excavationDepth + 0.05;
    g.add(lean);

    const base = new THREE.Mesh(new THREE.BoxGeometry(item.width, item.height * 0.65, item.depth), concMat);
    base.position.y = -item.excavationDepth + 0.1 + item.height * 0.325;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(item.width * 0.55, item.height * 0.35, item.depth * 0.55), concMat);
    neck.position.y = -item.excavationDepth + 0.1 + item.height * 0.825;
    g.add(neck);

    // Pedestal column up to ground 0
    const pedH = Math.max(0.15, item.excavationDepth - 0.1 - item.height);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.32, pedH, 0.32), concMat);
    ped.position.y = -pedH / 2;
    ped.castShadow = true;
    g.add(ped);

    if (item.kind === 'pile_cap') {
      const px = item.width * 0.3;
      const pz = item.depth * 0.3;
      for (const [ox, oz] of [[-px, -pz], [px, -pz], [px, pz], [-px, pz]]) {
        const pile = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 0.25), pileMat);
        pile.position.set(ox, -item.excavationDepth - 1.1, oz);
        g.add(pile);
      }
    }
  }

  g.position.set(item.x, 0, item.y);
  g.rotation.y = (-item.rotation * Math.PI) / 180;
  return g;
}

/** Build open sloped-wall earth excavation pit around foundations */
export function buildExcavationPit(plan: FloorPlan): THREE.Group | null {
  const fds = plan.foundations || [];
  if (fds.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxDepth = 1.3;
  for (const f of fds) {
    maxDepth = Math.max(maxDepth, f.excavationDepth + 0.12);
    const pad = Math.max(f.width, f.depth) * 0.5 + 0.7;
    minX = Math.min(minX, f.x - pad);
    maxX = Math.max(maxX, f.x + pad);
    minY = Math.min(minY, f.y - pad);
    maxY = Math.max(maxY, f.y + pad);
    if (f.x2 !== undefined && f.y2 !== undefined) {
      minX = Math.min(minX, f.x2 - pad);
      maxX = Math.max(maxX, f.x2 + pad);
      minY = Math.min(minY, f.y2 - pad);
      maxY = Math.max(maxY, f.y2 + pad);
    }
  }
  const g = new THREE.Group();
  const W = maxX - minX;
  const D = maxY - minY;
  const cx = (minX + maxX) / 2;
  const cz = (minY + maxY) / 2;

  const soilFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: '#7A6247', roughness: 0.98 })
  );
  soilFloor.rotation.x = -Math.PI / 2;
  soilFloor.position.set(cx, -maxDepth, cz);
  soilFloor.receiveShadow = true;
  g.add(soilFloor);

  const wallMat = new THREE.MeshStandardMaterial({ color: '#8F7354', roughness: 0.96, side: THREE.DoubleSide });
  // 4 excavation pit walls
  const walls: Array<[number, number, number, number, number]> = [
    [W, maxDepth, 0.08, cx, minY],
    [W, maxDepth, 0.08, cx, maxY],
    [0.08, maxDepth, D, minX, cz],
    [0.08, maxDepth, D, maxX, cz],
  ];
  for (const [ww, hh, dd, wx, wz] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, dd), wallMat);
    m.position.set(wx, -maxDepth / 2, wz);
    m.receiveShadow = true;
    g.add(m);
  }
  // Yellow-black hazard border around excavation rim
  const rim = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(W, 0.05, D)),
    new THREE.LineBasicMaterial({ color: '#EAB308' })
  );
  rim.position.set(cx, 0.04, cz);
  g.add(rim);
  return g;
}

/** Build 3D MEP pipe/conduit network with elbow spheres at vertices */
export function buildMepRunMesh(
  run: MepRun,
  baseElev: number,
  isSelected: boolean
): THREE.Group {
  const g = new THREE.Group();
  const def = MEP_SYSTEM_DEFS[run.system];
  const radius = Math.max(0.014, (run.diameterMm || def.defaultDiameterMm) / 2000);
  const color = isSelected ? '#1E5EFF' : def.color;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.32,
    metalness: run.system.startsWith('water') ? 0.15 : 0.08,
    emissive: isSelected ? '#1E5EFF' : color,
    emissiveIntensity: isSelected ? 0.35 : 0.12,
  });

  const pts = run.points;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.28, 10, 10), mat);
    joint.position.set(p.x, baseElev + p.elevation, p.y);
    g.add(joint);

    if (i > 0) {
      const a = new THREE.Vector3(pts[i - 1].x, baseElev + pts[i - 1].elevation, pts[i - 1].y);
      const b = new THREE.Vector3(p.x, baseElev + p.elevation, p.y);
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 0.02) continue;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), mat);
      cyl.position.copy(a).add(b).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      cyl.castShadow = true;
      g.add(cyl);
    }
  }
  return g;
}
