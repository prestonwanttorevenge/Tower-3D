import { DaNangLandmark, Language } from '../types/game';
import dragonBridgeImg from '../assets/images/sticker_dragon_bridge_1795452924957.jpg';
import hanBridgeImg from '../assets/images/sticker_han_bridge_1795452924610.jpg';
import carpDragonImg from '../assets/images/sticker_carp_dragon_1795452925035.jpg';
import linhUngImg from '../assets/images/sticker_linh_ung_1795452924696.jpg';
import adminCenterImg from '../assets/images/sticker_admin_center_1795452924311.jpg';
import goldenBridgeImg from '../assets/images/sticker_golden_bridge_1795452925202.jpg';
import banCoPeakImg from '../assets/images/sticker_ban_co_peak_1795452924028.jpg';

export const DANANG_LANDMARKS: DaNangLandmark[] = [
  {
    id: 'han_bridge',
    floor: 8,
    altitudeMeters: 4,
    nameVi: 'Cầu Sông Hàn',
    nameEn: 'Han River Swing Bridge',
    districtVi: 'Trung tâm Đà Nẵng · ~4m so với mực nước biển',
    districtEn: 'Central Da Nang · ~4m ASL',
    factVi: 'Cây cầu quay đầu tiên do kỹ sư Việt Nam thiết kế, tĩnh không mặt cầu khoảng 3,8m trên mực nước sông Hàn và xoay nhịp giữa 90 độ cho tàu qua.',
    factEn: 'Vietnam’s first locally engineered swing bridge, sitting ~3.8m above the Han River water level and rotating its center span 90° for vessels.',
    accentHex: '#2563EB',
    coordinates: '16.0722° N, 108.2266° E',
    imagePath: hanBridgeImg,
  },
  {
    id: 'carp_dragon',
    floor: 16,
    altitudeMeters: 10,
    nameVi: 'Cá Chép Hóa Rồng',
    nameEn: 'Carp-Turned-Dragon Statue',
    districtVi: 'Bờ Đông sông Hàn · ~10m so với mực nước biển',
    districtEn: 'East Han Riverbank · ~10m ASL',
    factVi: 'Tượng đá cẩm thạch trắng cao 7,5m, nặng gần 200 tấn đặt trên bệ bờ Đông sông Hàn (đỉnh tượng đạt ~10m so với mực nước biển).',
    factEn: 'A 7.5m-tall, 200-ton white marble statue on the eastern Han riverbank, reaching ~10m above sea level at its crest.',
    accentHex: '#E11D48',
    coordinates: '16.0635° N, 108.2294° E',
    imagePath: carpDragonImg,
  },
  {
    id: 'dragon_bridge',
    floor: 24,
    altitudeMeters: 24,
    nameVi: 'Cầu Rồng',
    nameEn: 'Dragon Bridge',
    districtVi: 'Quận Hải Châu · Sông Hàn · ~24m so với mực nước biển',
    districtEn: 'Hai Chau · Han River · ~24m ASL',
    factVi: 'Biểu tượng thép vàng dài 666m với tĩnh không 7m; đỉnh vòm thép và đầu rồng vươn cao khoảng 24m trên mặt sông Hàn, phun lửa và nước cuối tuần.',
    factEn: 'Iconic 666m golden steel dragon bridge with 7m clearance; its steel arch and dragon head rise ~24m above the Han River.',
    accentHex: '#F59E0B',
    coordinates: '16.0611° N, 108.2278° E',
    imagePath: dragonBridgeImg,
  },
  {
    id: 'linh_ung',
    floor: 34,
    altitudeMeters: 140,
    nameVi: 'Tượng Phật Quan Thế Âm Bồ Tát - Chùa Linh Ứng',
    nameEn: 'Linh Ung Lady Buddha',
    districtVi: 'Bãi Bụt · Bán đảo Sơn Trà · ~140m so với mực nước biển',
    districtEn: 'Bai But · Son Tra Peninsula · ~140m ASL',
    factVi: 'Tọa lạc lưng chừng sườn núi Bãi Bụt (~73m) cùng tượng Quan Thế Âm cao 67m, đỉnh tượng vươn tới khoảng 140m so với mực nước biển.',
    factEn: 'Perched on the Bai But slope (~73m ASL) with the 67m Lady Buddha statue rising to ~140m above sea level overlooking the East Sea.',
    accentHex: '#0D9488',
    coordinates: '16.0999° N, 108.2776° E',
    imagePath: linhUngImg,
  },
  {
    id: 'admin_center',
    floor: 44,
    altitudeMeters: 170,
    nameVi: 'Trung tâm Hành chính Đà Nẵng',
    nameEn: 'Da Nang Administrative Center',
    districtVi: '24 Trần Phú · Vịnh Đà Nẵng · ~170m so với mực nước biển',
    districtEn: '24 Tran Phu · Da Nang Bay · ~170m ASL',
    factVi: 'Tòa tháp 34 tầng cao 166,8m trên nền nội đô (~3m), đỉnh tháp đạt ~170m so với mực nước biển với hình dáng ngọn hải đăng hướng vịnh.',
    factEn: '34-story, 166.8m lighthouse-inspired tower on ~3m coastal ground, peaking at ~170m above sea level over Da Nang Bay.',
    accentHex: '#4F46E5',
    coordinates: '16.0772° N, 108.2239° E',
    imagePath: adminCenterImg,
  },
  {
    id: 'ban_co_peak',
    floor: 56,
    altitudeMeters: 696,
    nameVi: 'Đỉnh Bàn Cờ · Sơn Trà',
    nameEn: 'Ban Co Peak · Son Tra',
    districtVi: 'Bán đảo Sơn Trà · 696m so với mực nước biển',
    districtEn: 'Son Tra Peninsula · 696m ASL',
    factVi: 'Được mệnh danh là nóc nhà bán đảo Sơn Trà ở độ cao 696m so với mực nước biển, nơi đặt bàn cờ tiên ngắm trọn vịnh Đà Nẵng.',
    factEn: 'Known as the roof of Son Tra Peninsula at 696m above sea level, home to the summit stone chess table overlooking Da Nang Bay.',
    accentHex: '#7C3AED',
    coordinates: '16.1206° N, 108.2614° E',
    imagePath: banCoPeakImg,
  },
  {
    id: 'golden_bridge',
    floor: 70,
    altitudeMeters: 1414,
    nameVi: 'Cầu Vàng · Bà Nà Hills',
    nameEn: 'Golden Bridge · Ba Na Hills',
    districtVi: 'Núi Chúa · Hòa Vang · 1.414m so với mực nước biển',
    districtEn: 'Chua Mountain · Hoa Vang · 1,414m ASL',
    factVi: 'Cây cầu đi bộ dài 150m nằm ở độ cao thực tế 1.414m so với mực nước biển, được nâng đỡ bởi đôi bàn tay đá khổng lồ giữa mây Bà Nà.',
    factEn: 'A 150m pedestrian bridge sitting at 1,414m above sea level, cradled by giant weathered stone hands in the Ba Na clouds.',
    accentHex: '#D97706',
    coordinates: '15.9951° N, 107.9964° E',
    imagePath: goldenBridgeImg,
  },
];

export function getAltitudeAtFloor(floor: number): number {
  if (floor <= 0) return 0;
  let prevFloor = 0;
  let prevAlt = 0;
  for (const lm of DANANG_LANDMARKS) {
    if (floor <= lm.floor) {
      const ratio = (floor - prevFloor) / (lm.floor - prevFloor);
      return Math.round(prevAlt + (lm.altitudeMeters - prevAlt) * ratio);
    }
    prevFloor = lm.floor;
    prevAlt = lm.altitudeMeters;
  }
  return prevAlt + (floor - prevFloor) * 20;
}

export function formatAltitude(meters: number, lang: Language, withSeaLevel = false): string {
  const formatted = `${meters.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}m`;
  if (!withSeaLevel) return formatted;
  return lang === 'vi' ? `${formatted} so với mực nước biển` : `${formatted} ASL`;
}
