import type { Mineral, Palette } from '../mineral/shape'

export type ExamplePost = {
  id: string
  text: string
  author: string
  /** 수치 단계 1~10 */
  level: number
  mineral: Mineral
  daysAgo: number
  replies: string[]
}

const COLORS = {
  crystal: ['#1d3a4a', '#3f7f9a', '#7cc4d8', '#c3ecf4', '#ffffff'],
  amber: ['#4a2a08', '#a3600f', '#e09a2a', '#f7cf6e', '#fff3c4'],
  obsidian: ['#0b0a10', '#1f1b2b', '#3a3350', '#6b628a', '#cfc8ee'],
  amethyst: ['#2c1740', '#5e3489', '#9a63c9', '#cfa6ef', '#f6ecff'],
  lapis: ['#0e1840', '#1f3a8c', '#3d64c8', '#8fb0f0', '#f3d46a'],
  jade: ['#123222', '#2c6b48', '#56a676', '#9fd8b0', '#e8fff0'],
  ruby: ['#3a0d14', '#8a1f2e', '#d0435a', '#f39aa6', '#fff0f2'],
  topaz: ['#3e2a06', '#9a6d12', '#e3b33a', '#f8e08a', '#fffbe6'],
  rose: ['#43202f', '#91506a', '#d88ba3', '#f5c3d0', '#fff3f6'],
  moon: ['#2b3040', '#626b82', '#a0abc0', '#d5dcea', '#ffffff'],
  copper: ['#38180f', '#7d3a20', '#c56a3c', '#eda878', '#ffe9d3'],
  teal: ['#08302f', '#12625c', '#2ba396', '#83dccb', '#e4fff8'],
  olive: ['#262a0c', '#59621b', '#98a636', '#d0da7c', '#faffd8'],
} as const satisfies Record<string, Palette>

const mineral = (name: string, desc: string, color: keyof typeof COLORS, seed: number): Mineral => ({
  name,
  desc,
  palette: COLORS[color],
  seed,
})

/** 캘 수 있는 예시 글. 얕은 곳(최근)부터 깊은 곳(오래전) 순서다. */
export const DIGGABLE_POSTS: ExamplePost[] = [
  {
    id: 'dig-01', level: 1, daysAgo: 4, author: '익명', replies: [],
    text: '편의점 문을 한참 밀었다. 「당기세요」를 소리 내어 읽으면서도 밀었다.',
    mineral: mineral('밀당 월장석', '밀어도 안 되면 당겨야 빛나는 하얀 돌', 'moon', 5),
  },
  {
    id: 'dig-02', level: 4, daysAgo: 10, author: '음소거', replies: [],
    text: '화상 회의에서 마이크가 꺼진 줄 알고 노래를 불렀다. 2절까지 아무도 말리지 않았다.',
    mineral: mineral('이절 석류석', '혼자인 줄 알 때 가장 크게 울리는 붉은 돌', 'ruby', 8),
  },
  {
    id: 'dig-03', level: 3, daysAgo: 16, author: '익명', replies: [],
    text: '버스에서 하차 벨인 줄 알고 옆 사람 가방 단추를 눌렀다. 가방 주인이 대신 벨을 눌러 줬다.',
    mineral: mineral('하차 벽옥', '누르면 아무 소리도 나지 않는 둥근 돌', 'copper', 1),
  },
  {
    id: 'dig-04', level: 6, daysAgo: 24, author: '익명', replies: [],
    text: '소개팅에서 상대 이름을 세 시간 동안 틀리게 불렀다. 헤어질 때 명함을 받고 알았다.',
    mineral: mineral('딴이름 장미석', '부를수록 조금씩 멀어지는 분홍 돌', 'rose', 12),
  },
  {
    id: 'dig-05', level: 2, daysAgo: 32, author: '장보는사람', replies: [],
    text: '마트에서 남의 카트를 끌고 계산대까지 갔다. 기저귀가 나와서야 알았다.',
    mineral: mineral('남의카트 감람석', '내 것인 줄 알고 끝까지 끌고 온 초록 돌', 'olive', 6),
  },
  {
    id: 'dig-06', level: 7, daysAgo: 40, author: '익명', replies: [],
    text: '엄마한테 보낼 말을 동호회 단체방에 보냈다. 「나 오늘 화장실 다섯 번 감」이었다.',
    mineral: mineral('다섯번 황옥', '모두가 한꺼번에 안부를 물어 온 노란 돌', 'topaz', 20),
  },
  {
    id: 'dig-07', level: 5, daysAgo: 51, author: '익명', replies: [],
    text: '헬스장에서 기구에 거꾸로 앉아 열심히 운동했다. 옆 사람이 따라 하려다 멈췄다.',
    mineral: mineral('거꾸로 공작석', '뒤집어 보아도 어느 쪽이 앞인지 모르는 돌', 'teal', 24),
  },
  {
    id: 'dig-08', level: 4, daysAgo: 63, author: '익명', replies: [],
    text: '미용실에서 못 알아듣고 계속 「네, 좋아요」라고 했다. 거울을 보니 앞머리가 없었다.',
    mineral: mineral('네좋아요 흑요석', '고개를 끄덕일 때마다 짧아지는 검은 돌', 'obsidian', 32),
  },
  {
    id: 'dig-09', level: 7, daysAgo: 77, author: '공룡잠옷', replies: [],
    text: '발표하는 내내 화면 한쪽에 내 장바구니가 떠 있었다. 첫 질문이 공룡 잠옷은 샀냐는 거였다.',
    mineral: mineral('장바구니 비취', '담아 두기만 했는데 모두가 알게 된 돌', 'jade', 14),
  },
  {
    id: 'dig-10', level: 8, daysAgo: 91, author: '익명', replies: [],
    text: '과제 파일 대신 고백 연습 글을 냈다. 맞춤법만 고쳐져서 돌아왔다.',
    mineral: mineral('빨간줄 루비', '마음은 그대로 두고 띄어쓰기만 고친 붉은 돌', 'ruby', 18),
  },
  {
    id: 'dig-11', level: 3, daysAgo: 111, author: '익명', replies: [],
    text: '도서관에서 이어폰이 빠진 줄 모르고 강아지 영상을 봤다. 강아지가 열 번쯤 짖었다.',
    mineral: mineral('멍멍 호박석', '조용한 곳에서만 짖는 갈색 돌', 'amber', 40),
  },
  {
    id: 'dig-12', level: 8, daysAgo: 130, author: '익명', replies: [],
    text: '새 직장 첫 회식에서 건배사로 전 직장 이름을 외쳤다. 다들 일단 마셨다.',
    mineral: mineral('건배 자수정', '부딪히는 순간 아차 소리가 나는 보랏빛 돌', 'amethyst', 9),
  },
  {
    id: 'dig-13', level: 6, daysAgo: 159, author: '누구게', replies: [],
    text: '친구인 줄 알고 뒤에서 눈을 가리고 「누구게」라고 했다. 정말로 모르는 사람이었다.',
    mineral: mineral('누구게 청금석', '눈을 가려도 정답이 나오지 않는 파란 돌', 'lapis', 28),
  },
  {
    id: 'dig-14', level: 9, daysAgo: 188, author: '익명', replies: [],
    text: '결혼식에 가서 축의금을 내고 밥까지 먹었다. 신랑을 보고서야 옆 식장인 걸 알았다.',
    mineral: mineral('옆식장 진주석', '모르는 사람의 행복을 진심으로 빌어 준 돌', 'moon', 34),
  },
  {
    id: 'dig-15', level: 5, daysAgo: 233, author: '익명', replies: [],
    text: '택시에 타서 갈 곳을 말했다. 택시가 아니라 신호를 기다리던 아저씨 차였다.',
    mineral: mineral('빈차 황수정', '타고 나서야 빈 차가 아닌 걸 알게 되는 돌', 'topaz', 17),
  },
  {
    id: 'dig-16', level: 9, daysAgo: 280, author: '비오는날', replies: [],
    text: '좋아하던 사람이 할 말이 있다길래 나도 좋아한다고 했다. 빌려 간 우산 얘기였다.',
    mineral: mineral('우산 수정', '비가 그친 뒤에도 돌려주지 못한 맑은 돌', 'crystal', 23),
  },
  {
    id: 'dig-17', level: 8, daysAgo: 360, author: '익명', replies: [],
    text: '면접 끝에 「감사합니다」 대신 「잘 먹겠습니다」라고 했다. 면접관이 맛있게 드시라고 했다.',
    mineral: mineral('잘먹 홍옥수', '긴장하면 배고픈 말이 먼저 나오는 돌', 'copper', 45),
  },
  {
    id: 'dig-18', level: 10, daysAgo: 451, author: '익명', replies: [],
    text: '동네 축제 무대에서 춤을 추다 바지가 터졌다. 앙코르가 나와서 한 번 더 췄다.',
    mineral: mineral('앙코르 장미석', '터지는 소리와 박수 소리가 같이 나는 돌', 'rose', 50),
  },
  {
    id: 'dig-19', level: 9, daysAgo: 630, author: '익명', replies: [],
    text: '헤어진 사람 집 앞에 긴 편지를 두고 왔다. 옆집이었고, 옆집에서 답장이 왔다.',
    mineral: mineral('옆집 남옥', '엉뚱한 곳에서 위로를 받은 청록색 돌', 'teal', 56),
  },
  {
    id: 'dig-20', level: 10, daysAgo: 880, author: '이등', replies: [],
    text: '전교생 앞으로 상을 받으러 나갔다. 이름이 같은 애가 뒤에서 걸어 나왔다.',
    mineral: mineral('동명이인 흑요석', '똑같은 이름으로 불리는 돌이 하나 더 있는 돌', 'obsidian', 29),
  },
]

/** 굳는 중인 예시 글 */
export const HARDENING_POSTS: ExamplePost[] = [
  {
    id: 'hard-01', level: 3, daysAgo: 0.5, author: '익명', replies: [],
    text: '자동문이 안 열려서 앞에서 손을 크게 흔들었다. 그냥 유리 벽이었고 안에서 누가 같이 흔들어 줬다.',
    mineral: mineral('유리벽 수정', '있는 줄 모르고 한참 인사한 투명한 돌', 'crystal', 31),
  },
  {
    id: 'hard-02', level: 5, daysAgo: 3, author: '숙면', replies: [],
    text: '요가 수업에서 누웠다가 잠들었다. 눈을 뜨니 다음 반 사람들이 누워 있었다.',
    mineral: mineral('쿨쿨 비취', '가만히 두면 다음 시간까지 자는 초록 돌', 'jade', 15),
  },
  {
    id: 'hard-03', level: 7, daysAgo: 12, author: '익명', replies: [],
    text: '온라인 수업에서 카메라가 켜진 줄 모르고 얼굴에 팩을 붙였다. 출석에 대답하다가 떨어졌다.',
    mineral: mineral('철퍼덕 월장석', '촉촉할 때 떨어지면 소리가 큰 하얀 돌', 'moon', 38),
  },
  {
    id: 'hard-04', level: 9, daysAgo: 100, author: '익명', replies: [],
    text: '친구 깜짝 생일 파티에 제일 먼저 가서 숨었다. 다음 주였고, 친구 가족과 저녁을 먹었다.',
    mineral: mineral('일주일 자수정', '너무 일찍 숨어서 아무도 찾지 않은 돌', 'amethyst', 42),
  },
]

/** 이미 캐진 예시 글. 글, 단계, 날짜, 답장은 SCREEN_DESIGN.md 4장 그대로다. */
export const DUG_POSTS: ExamplePost[] = [
  {
    id: 'dug-01', level: 4, daysAgo: 60, author: '익명',
    text: '수업 중에 교수님을 엄마라고 불렀다. 앞줄이 다 돌아봤다.',
    mineral: mineral('메아리 수정', '한 번 부른 말이 자꾸 되돌아오는 맑은 돌', 'crystal', 11),
    replies: ['나도 지난주에 그랬어. 난 아빠라고 했어.'],
  },
  {
    id: 'dug-02', level: 2, daysAgo: 5, author: '익명',
    text: '모르는 사람이 손을 흔들길래 반갑게 인사했다. 내 뒷사람한테 한 거였다.',
    mineral: mineral('헛손질 호박석', '들어 올린 손을 내릴 곳이 없어 굳은 돌', 'amber', 2),
    replies: ['그 사람도 집에 가서 네 생각 했을걸.'],
  },
  {
    id: 'dug-03', level: 9, daysAgo: 240, author: '익명',
    text: '친구 흉을 보는 메시지를 그 친구한테 보냈다.',
    mineral: mineral('식은땀 흑요석', '보낸 순간 등이 서늘해지는 검은 돌', 'obsidian', 37),
    replies: [],
  },
  {
    id: 'dug-04', level: 3, daysAgo: 150, author: '익명',
    text: '엘리베이터에 혼자인 줄 알고 춤을 췄다. 문이 열려 있었다.',
    mineral: mineral('스텝 자수정', '문이 닫혀야 마음 놓고 반짝이는 보랏빛 돌', 'amethyst', 41),
    replies: ['본 사람은 하루 종일 기분 좋았을 거야.'],
  },
  {
    id: 'dug-05', level: 5, daysAgo: 180, author: '익명',
    text: '알바 첫날 큰 소리로 퇴근 인사를 하고 창고로 들어갔다. 나올 수가 없었다.',
    mineral: mineral('유턴 청금석', '들어간 길로 다시 나오기 어려운 파란 돌', 'lapis', 53),
    replies: [],
  },
  {
    id: 'dug-06', level: 1, daysAgo: 1, author: '익명',
    text: '카페에서 따뜻한 아이스 아메리카노를 시켰다. 직원분이 한참 생각했다.',
    mineral: mineral('미지근 옥', '차갑지도 뜨겁지도 않은 연한 초록 돌', 'jade', 67),
    replies: ['그래서 뭐가 나왔는지가 제일 궁금해.'],
  },
]
