/**
 * Na Hang V2 personas — 7-dimension individualised appearance (PersonaAppearance3D) + daily itineraries.
 * Pure data (validators audit dimensions, spawn coordinates and route steps).
 */
export type HeightClass = 'short' | 'average' | 'tall'
export type BuildType = 'skinny' | 'slender' | 'athletic' | 'stocky' | 'plump'
export type HairStyle =
  | 'long_twin_braids'
  | 'wavy_bob'
  | 'high_bun_with_tendrils'
  | 'short_side_part'
  | 'cropped_captain_with_mustache'
  | 'elder_topknot_and_long_beard'
  | 'ponytail_with_headband'
export type HatType =
  | 'tay_indigo_headscarf'
  | 'engineer_hard_hat'
  | 'artist_beret'
  | 'captain_non_la'
  | 'traditional_khan_xep'
  | 'baker_kerchief'
  | 'red_dao_headdress'
  | 'tay_bamboo_hat'
export type PropKind = 'tea_basket' | 'clipboard' | 'copper_kettle' | 'boat_oar' | 'dragon_lantern_staff' | 'banh_ngo_tray' | 'herb_basket' | 'dan_tinh_lute'

export interface PersonaAppearance3D {
  height_m: number
  height_class: HeightClass
  height_scale: number
  build_type: BuildType
  width_scale: number
  skin_tone: string
  has_glasses: boolean
  hair_color: string
  hair_length: 'short' | 'medium' | 'long'
  hair_style: HairStyle
  hat_type: HatType
  hat_color: string
  clothing_style: string
  primary_color: string
  secondary_color: string
  accent_color: string
  held_prop: PropKind
  held_prop_label: string
}

export interface PersonaDef {
  persona_id: string
  name: string
  short_name: string
  emoji: string
  role_vi: string
  itinerary: string[]
  speed_mps: number
  phase_s: number
  greeting: string
  appearance: PersonaAppearance3D
}

/** +50 % visibility boost on every living creature (human base 1.73–2.22 m -> 2.60–3.33 m). */
export const LIVING_CREATURE_SCALE_BOOST = 1.5

export const PERSONAS: PersonaDef[] = [
  {
    persona_id: 'luong_thi_mai', name: 'Lương Thị Mai', short_name: 'Mai', emoji: '🍵', role_vi: 'Người hái chè Tày',
    itinerary: ['tay_stilt_house_luong', 'cho_phien', 'ban_tay_homestay'], speed_mps: 1.25, phase_s: 0,
    greeting: 'Chè shan tuyết mới hái đây, mời khách uống một chén!',
    appearance: { height_m: 1.73, height_class: 'short', height_scale: 0.85, build_type: 'slender', width_scale: 0.86, skin_tone: '#f0c4a2', has_glasses: false,
      hair_color: '#1b1410', hair_length: 'long', hair_style: 'long_twin_braids', hat_type: 'tay_indigo_headscarf', hat_color: '#25335c',
      clothing_style: 'tay_indigo_tunic_with_silver_torque', primary_color: '#24315e', secondary_color: '#1a1a24', accent_color: '#c9ccd6', held_prop: 'tea_basket', held_prop_label: 'Gùi tre hái chè & ấm trà' },
  },
  {
    persona_id: 'hoang_van_po', name: 'Hoàng Văn Pó', short_name: 'Pó', emoji: '🏮', role_vi: 'Thủ từ Miếu Thần Sông Gâm',
    itinerary: ['tay_stilt_house_hoang', 'mieu_than_song_gam', 'nha_van_hoa'], speed_mps: 0.95, phase_s: 40,
    greeting: 'Thần sông Gâm phù hộ cho bản làng mưa thuận gió hòa.',
    appearance: { height_m: 1.86, height_class: 'average', height_scale: 0.93, build_type: 'skinny', width_scale: 0.74, skin_tone: '#b57449', has_glasses: false,
      hair_color: '#e8e4dc', hair_length: 'long', hair_style: 'elder_topknot_and_long_beard', hat_type: 'traditional_khan_xep', hat_color: '#2b2b33',
      clothing_style: 'ceremonial_ao_dai_with_gold_medallion', primary_color: '#3b2a5a', secondary_color: '#e9e2cf', accent_color: '#d9a62e', held_prop: 'dragon_lantern_staff', held_prop_label: 'Gậy đầu rồng treo đèn lồng đỏ' },
  },
  {
    persona_id: 'nguyen_quoc_bao', name: 'Nguyễn Quốc Bảo', short_name: 'Bảo', emoji: '⚡', role_vi: 'Kỹ sư vận hành thủy điện',
    itinerary: ['nha_trung_bay_thuy_dien', 'nha_may_thuy_dien', 'ca_phe_ho_na_hang'], speed_mps: 1.55, phase_s: 10,
    greeting: 'Hôm nay ba tổ máy chạy đều, 342 MW lên lưới!',
    appearance: { height_m: 2.22, height_class: 'tall', height_scale: 1.09, build_type: 'athletic', width_scale: 1.12, skin_tone: '#dead80', has_glasses: false,
      hair_color: '#2a1d14', hair_length: 'short', hair_style: 'short_side_part', hat_type: 'engineer_hard_hat', hat_color: '#f2f2ee',
      clothing_style: 'engineer_shirt_with_hi_vis_vest', primary_color: '#2f5f9e', secondary_color: '#3a3f4a', accent_color: '#ff9f1a', held_prop: 'clipboard', held_prop_label: 'Bảng kẹp hồ sơ vận hành' },
  },
  {
    persona_id: 'tran_thu_ha', name: 'Trần Thu Hà', short_name: 'Hà', emoji: '☕', role_vi: 'Chủ quán cà phê ven hồ',
    itinerary: ['ca_phe_ho_na_hang', 'quan_ca_lang_nuong', 'nha_trung_bay_thuy_dien'], speed_mps: 1.2, phase_s: 22,
    greeting: 'Cà phê trứng nóng ngắm hồ Na Hang đây ạ!',
    appearance: { height_m: 1.95, height_class: 'average', height_scale: 0.98, build_type: 'slender', width_scale: 0.9, skin_tone: '#f7d8bf', has_glasses: false,
      hair_color: '#3b2416', hair_length: 'medium', hair_style: 'ponytail_with_headband', hat_type: 'tay_bamboo_hat', hat_color: '#d8b46a',
      clothing_style: 'barista_apron_over_linen_blouse', primary_color: '#f2e6d0', secondary_color: '#6b4a30', accent_color: '#2aa198', held_prop: 'copper_kettle', held_prop_label: 'Ấm đồng cổ ngỗng & túi da' },
  },
  {
    persona_id: 'dang_thi_xuan', name: 'Đặng Thị Xuân', short_name: 'Xuân', emoji: '🌿', role_vi: 'Thầy thuốc nam người Dao Đỏ',
    itinerary: ['cho_phien', 'tiem_banh_ngo', 'nha_van_hoa'], speed_mps: 1.1, phase_s: 55,
    greeting: 'Lá thuốc tắm người Dao, khách mua về ngâm chân nhé.',
    appearance: { height_m: 1.79, height_class: 'short', height_scale: 0.88, build_type: 'stocky', width_scale: 1.28, skin_tone: '#ce9265', has_glasses: false,
      hair_color: '#120d0a', hair_length: 'long', hair_style: 'high_bun_with_tendrils', hat_type: 'red_dao_headdress', hat_color: '#d7262e',
      clothing_style: 'red_dao_embroidered_lapels_with_silver_bells', primary_color: '#1d1f2e', secondary_color: '#d7262e', accent_color: '#e9e2cf', held_prop: 'herb_basket', held_prop_label: 'Giỏ lá thuốc rừng đỏ' },
  },
  {
    persona_id: 'ma_van_thang', name: 'Ma Văn Thắng', short_name: 'Thắng', emoji: '⛵', role_vi: 'Thuyền trưởng du lịch hồ',
    itinerary: ['ca_phe_ho_na_hang', 'nha_trung_bay_thuy_dien', 'quan_ca_lang_nuong'], speed_mps: 1.35, phase_s: 70,
    greeting: 'Lên thuyền đi thác Mơ, cọc Vài Phạ không khách ơi!',
    appearance: { height_m: 2.05, height_class: 'tall', height_scale: 1.03, build_type: 'stocky', width_scale: 1.36, skin_tone: '#c8895c', has_glasses: false,
      hair_color: '#1f1712', hair_length: 'short', hair_style: 'cropped_captain_with_mustache', hat_type: 'captain_non_la', hat_color: '#e6cf8f',
      clothing_style: 'captain_shirt_with_life_preserver_collar', primary_color: '#e9eef2', secondary_color: '#1f3b5a', accent_color: '#e8452c', held_prop: 'boat_oar', held_prop_label: 'Mái chèo gỗ' },
  },
  {
    persona_id: 'vi_thi_ngoc', name: 'Vi Thị Ngọc', short_name: 'Ngọc', emoji: '🌽', role_vi: 'Thợ làm bánh ngô',
    itinerary: ['tiem_banh_ngo', 'cho_phien', 'mieu_than_song_gam'], speed_mps: 1.0, phase_s: 33,
    greeting: 'Bánh ngô nướng thơm phức vừa ra lò!',
    appearance: { height_m: 1.82, height_class: 'average', height_scale: 0.9, build_type: 'plump', width_scale: 1.34, skin_tone: '#f3cbb0', has_glasses: false,
      hair_color: '#2b1b12', hair_length: 'medium', hair_style: 'wavy_bob', hat_type: 'baker_kerchief', hat_color: '#f6efe2',
      clothing_style: 'baker_apron_over_floral_blouse', primary_color: '#f0a3b5', secondary_color: '#fbf6ec', accent_color: '#f2c230', held_prop: 'banh_ngo_tray', held_prop_label: 'Mẹt tre bánh ngô vàng' },
  },
  {
    persona_id: 'pham_minh_khoi', name: 'Phạm Minh Khôi', short_name: 'Khôi', emoji: '🎨', role_vi: 'Họa sĩ & nghệ nhân đàn tính',
    itinerary: ['nha_van_hoa', 'ban_tay_homestay', 'nha_trung_bay_thuy_dien'], speed_mps: 1.15, phase_s: 15,
    greeting: 'Đàn tính, hát then dưới chân đập thủy điện — đẹp lắm!',
    appearance: { height_m: 2.12, height_class: 'tall', height_scale: 1.06, build_type: 'skinny', width_scale: 0.78, skin_tone: '#e6ba95', has_glasses: true,
      hair_color: '#4a3226', hair_length: 'short', hair_style: 'short_side_part', hat_type: 'artist_beret', hat_color: '#8b2f3a',
      clothing_style: 'artist_smock_with_scarf', primary_color: '#6c8f6a', secondary_color: '#2f2f3a', accent_color: '#f2c230', held_prop: 'dan_tinh_lute', held_prop_label: 'Đàn tính bầu' },
  },
]
