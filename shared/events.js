// 서버와 클라이언트가 함께 쓰는 종목 메타데이터.
// mode: 'survive' = 시간이 끝날 때 살아 있으면 성공, 'reach' = 목표 지점에 도달하면 성공
// role: 'sniper' | 'warden' = 한 명이 특수 역할(부족하면 BOT)

export const EVENTS = [
  { id: 'minefield',   name: '지뢰 회랑',     mode: 'reach',   duration: 100,
    desc: '탐지기 신호음을 들으며 지뢰밭을 건너라. 한 번 밟으면 다리를 잃고 기어가야 한다. 폭발은 주변 사람도 휘말리고, 시체는 길을 막는다. 뒤에서 분쇄기가 다가온다.' },
  { id: 'sniper',      name: '감시탑',        mode: 'reach',   duration: 85, role: 'sniper', rotate: true,
    desc: '모두가 한 번씩 돌아가며 초소의 저격수가 된다. 나머지는 붉은 레이저를 보며 엄폐물을 타고 초소 아래를 지나 지하 통로까지 가라. 머리는 즉사, 몸은 한 번 버티지만 느려진다.' },
  { id: 'barricade',   name: '바리케이드 저격', mode: 'survive', duration: 27, turnDur: 27, role: 'sniper', rotate: true, earlyEnd: true,
    desc: '모두가 한 번씩 감시탑의 저격수가 되고, 나머지는 일자 바리케이드 뒤에 숨는다. 빛의 가림막이 있는 6초 동안 자리를 잡고, 가림막이 걷히면 저격수가 3발을 쏜다. 3발을 다 쏘면 다음 저격수 차례. 총알은 판자·포대자루·상자·드럼통을 뚫고 들어오며 맞은 곳은 크게 부서진다. 바리케이드는 저격수마다 새로 배정된다. 머리 65 · 몸통 34 · 다리 21 (체력 100). K 숙이기 · X 엎드리기 · Shift 달리기.' },
  { id: 'debris',      name: '부유 잔해',     mode: 'survive', duration: 60,
    desc: '밟은 잔해는 잠시 후 무너진다. 끝까지 발 디딜 곳을 찾아라.' },
  { id: 'wrongway',    name: '역행 에스컬레이터', mode: 'survive', duration: 60,
    desc: '거꾸로 내려가는 에스컬레이터. 화면 위 방향키(W A S D / 방향키, 모바일은 조이스틱 튕기기)를 맞게 빨리 눌러야 달려 올라간다. 틀리면 비틀거리고, 밀려 내려가면 분쇄기.' },
  { id: 'footing',     name: '흔들리는 발판', mode: 'survive', duration: 60,
    desc: '발판의 ×○□ 기호가 섞인다. 발표된 기호 칸만 남고 나머지는 무너진다. 무너진 칸은 점점 덜 돌아온다. 남을 밀어 떨어뜨릴 수도 있다.' },
  { id: 'tunnel',      name: '환기 터널',     mode: 'reach',   duration: 80,
    desc: '레이저 차단막을 통과하라. 낮은 빔은 점프, 높은 빔은 웅크리기(K), 전면 빔은 꺼질 때까지 기다려라.' },
  { id: 'rebound',     name: '도탄 구역',     mode: 'survive', duration: 75, lastStanding: true,
    desc: '사방에서 튀어나온 칼날 원반이 벽에 튕기며 날아다닌다. 피하고, 밀치고, 최후의 1인이 되어라.' },
  { id: 'press',       name: '유압 프레스',   mode: 'survive', duration: 60,
    desc: '경고등이 켜진 칸에는 프레스가 내려온다. 밑에 있지 마라.' },
  { id: 'filter',      name: '필터',          mode: 'survive', duration: 70,
    desc: '구멍 뚫린 벽이 밀려온다. 구멍 모양에 몸을 맞춰라. 낮은 구멍은 웅크려야 한다.' },
  { id: 'spine',       name: '척추 분쇄기',   mode: 'survive', duration: 65,
    desc: '천장이 내려온다. 노란 경고 = 웅크리기, 붉은 경고 = 바닥 홈으로 숨어라.' },
  { id: 'gas',         name: '가스 배출',     mode: 'survive', duration: 70,
    desc: '독가스가 차오른다. 높은 곳으로 올라가라. 가스 속에서는 숨이 오래가지 않는다.' },
  { id: 'warden',      name: '내부자',        mode: 'reach',   duration: 75, role: 'warden',
    desc: '누군가 통제실에서 함정을 조작한다. 통로를 건너 출구로 가라. 통제자는 1~6 키로 구역 함정을 작동한다.' },
  { id: 'redlight',    name: '감시자',        mode: 'reach',   duration: 80,
    desc: '감시자의 눈이 붉게 빛날 때 움직이면 사살된다. 초록일 때만 전진하라.' },
  { id: 'assembly',    name: '조립 라인',     mode: 'survive', duration: 70,
    desc: '화면의 부품 기호와 같은 발판 위에 서 있어라. 나머지 발판엔 전류가 흐른다.' },
  { id: 'memory',      name: '기억 격자',     mode: 'survive', duration: 70,
    desc: '잠깐 밝혀지는 칸을 기억하라. 불이 꺼지면 나머지 칸은 모두 떨어진다.' },
  { id: 'searchlight', name: '탐조등',        mode: 'reach',   duration: 85,
    desc: '탐조등 빛에 잡히면 사격당한다. 엄폐물 그림자를 따라 철문까지 가라.' },
  { id: 'collapse',    name: '천장 붕괴',     mode: 'survive', duration: 60,
    desc: '바닥의 붉은 그림자는 낙하 지점이다. 무너지는 천장을 피하라.' },
  { id: 'sweeper',     name: '회전 쇄골기',   mode: 'survive', duration: 60,
    desc: '회전하는 팔을 넘어라. 낮은 팔은 점프, 높은 팔은 웅크리기.' },
  { id: 'incinerator', name: '소각로',        mode: 'survive', duration: 60,
    desc: '격자 바닥이 달아오르면 곧 화염이 치솟는다. 식은 칸을 찾아라.' },
  { id: 'parkour',     name: '폐허 파쿠르',   mode: 'reach',   duration: 80,
    desc: '모든 구간을 점프로 넘어 탈출구까지: 기둥 건너뛰기, 움직이는 발판, 허들과 진자 망치, 무너지는 판자, 상자 오르기, 점점 작아지는 가시 구덩이 발판. 뒤에서 분쇄 벽이 쫓아온다. (Shift 질주 + Space)' },
  { id: 'meal',        name: '식사 시간',     mode: 'reach',   duration: 120,
    desc: '감독관이 등을 돌리면 행동 버튼(E·Space·클릭)을 연타해 콩을 집어 먹어라. 보고 있을 때 손을 움직이면 사살. 흘깃 보는 척 속임수도 있다. 그릇을 다 비우면 생존.' },
  { id: 'smoke',       name: '담배 한 대',    mode: 'reach',   duration: 40,
    desc: '행동 버튼을 누르고 있으면 빨아들인다. 너무 오래 빨면 기침해서 시간을 버린다. 적당히 끊어 가며 시간 안에 한 개비를 다 피워라.' },
  { id: 'train',       name: '열차 터널',     mode: 'survive', duration: 70,
    desc: '열차가 오기 전에 초록불 홈에 숨어라. 한 칸에 한 명만 산다. 붉은 홈은 낙석. 열차가 지나가면 홈의 압착기가 작동하니 바로 나와라. 초록 홈은 매번 하나씩 줄어든다.' },
  { id: 'spider',      name: '등골 거미',     mode: 'survive', duration: 75,
    desc: '기계 거미가 가장 가까운 사람의 등에 붙는다. 째깍임이 끝나면 허리가 꺾인다. 붙었다면 다른 사람을 밀쳐(J·좌클릭) 넘겨라. 거미는 점점 빨라진다.' },
  { id: 'sorting',     name: '분류 작업',     mode: 'survive', duration: 75, lastStanding: true,
    desc: '작업대의 물건이 기계 장치면 ◀(A·←) 재활용, 예술품이면 ▶(D·→) 소각. 맞으면 +1, 틀리면 -1. 일정 시간마다 최하위가 압착된다.' },
  { id: 'scrap',       name: '폐물 발판',     mode: 'survive', duration: 75,
    desc: '발판 위로 폐물이 쏟아진다. E로 들고 E로 던져라(남에게 던져도 된다). 내 발판에 폐물이 한계 이상 오래 쌓이면 피스톤이 내려온다. 맞으면 넘어지고 밀려난다.' },
  { id: 'crates',      name: '상자 쟁탈',     mode: 'survive', duration: 75,
    desc: '가운데 상자를 E로 들어 내 기지에 내려놓아라. 남의 기지에서 훔쳐도 된다. 밀치면 상자를 떨어뜨린다. 끝났을 때 상자가 가장 적은 사람이 제거된다.' },
  { id: 'infection',   name: '감염 사무실',   mode: 'reach',   duration: 100,
    desc: '사무실 서류함과 책상 서랍을 열어(E 누르고 있기) 백신 주사기를 찾아라. 찾는 순간 정전 — 숨바꼭질! 찾은 사람이 술래(손전등)가 되고, 잡힌 사람도 술래 편이 된다. 옷장·서류함 뒤에 숨어 60초를 버텨라.' },
  { id: 'gunsmith',    name: '조립 공장',     mode: 'survive', duration: 90, lastStanding: true,
    desc: '흩어진 부품을 내 조립 순서대로 하나씩 들어(E) 내 작업대에서 조립(E). 5개를 모으면 나팔총 완성 — 바라보는 쪽으로 산탄 사격. 재장전이 길다. 최후의 1인.' },
  { id: 'chisel',      name: '조각 시험',     mode: 'survive', duration: 80,
    desc: '3초 동안 보여주는 큐브의 깎인 모양을 외워라. 방향키로 칸 선택, Space/E 깎기, R 초기화, Enter 제출. 틀리거나 시간이 지나면 산탄총. 판마다 1초씩 줄어든다.' },
  { id: 'electric',    name: '누전 수조',     mode: 'survive', duration: 65,
    desc: '물이 깜빡이면 곧 전류가 흐른다. 떠다니는 절연판 위로 올라가라.' },
];

export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

export const MAX_PLAYERS = 8;

// 난이도: 함정의 시간 흐름 배율 (경고·빈도·속도가 함께 빨라진다)
export const DIFFICULTIES = [
  { id: 'easy', name: '쉬움', k: 0.75 },
  { id: 'normal', name: '보통', k: 1 },
  { id: 'hard', name: '어려움', k: 1.3 },
  { id: 'hell', name: '지옥', k: 1.6 },
];
export const DIFF_BY_ID = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));

export const PLAYER_COLORS = [
  '#b3392f', '#3c6e9e', '#c9a13b', '#4f8a4a', '#8e4fa0', '#c46a2b', '#3e9a96', '#9a9a9a',
];

// 결정적(seeded) 난수 — 서버/클라이언트 모두 같은 결과를 만든다.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
