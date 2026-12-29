import type { Mineral } from './shape'

/** Gemini가 응답하지 않을 때 쓰는 광물. 어떤 글에 붙어도 되도록 글 내용은 담지 않는다. */
export const SAMPLE_MINERALS: Mineral[] = [
  { name: '홍조 루비', desc: '떠올릴 때마다 얼굴이 달아오르는 붉은 돌', palette: ['#3a0d14', '#8a1f2e', '#d0435a', '#f39aa6', '#fff0f2'], seed: 24 },
  { name: '이불킥 황옥', desc: '밤마다 발끝이 저절로 움직이게 만드는 노란 돌', palette: ['#3e2a06', '#9a6d12', '#e3b33a', '#f8e08a', '#fffbe6'], seed: 7 },
  { name: '아차 자수정', desc: '한 박자 늦게 깨달은 순간이 굳은 보랏빛 돌', palette: ['#2c1740', '#5e3489', '#9a63c9', '#cfa6ef', '#f6ecff'], seed: 8 },
  { name: '모른척 비취', desc: '아무 일 없었다는 듯 매끈한 초록 돌', palette: ['#123222', '#2c6b48', '#56a676', '#9fd8b0', '#e8fff0'], seed: 1 },
  { name: '한숨 청금석', desc: '길게 내쉰 숨이 차곡차곡 쌓인 파란 돌', palette: ['#0e1840', '#1f3a8c', '#3d64c8', '#8fb0f0', '#e6eeff'], seed: 14 },
  { name: '쥐구멍 흑요석', desc: '숨고 싶은 마음만큼 새까만 돌', palette: ['#0b0a10', '#1f1b2b', '#3a3350', '#6b628a', '#cfc8ee'], seed: 20 },
  { name: '진땀 남옥', desc: '손에 쥐면 조금 축축한 청록색 돌', palette: ['#08302f', '#12625c', '#2ba396', '#83dccb', '#e4fff8'], seed: 5 },
  { name: '화끈 홍옥수', desc: '식은 줄 알았는데 아직 따뜻한 주황 돌', palette: ['#421405', '#94350d', '#e8692a', '#ffad75', '#fff0e0'], seed: 6 },
  { name: '멋쩍은 장미석', desc: '머리를 긁적일 때마다 반짝이는 분홍 돌', palette: ['#43202f', '#91506a', '#d88ba3', '#f5c3d0', '#fff3f6'], seed: 32 },
  { name: '멍한 월장석', desc: '머릿속이 하얘진 순간을 닮은 돌', palette: ['#2b3040', '#626b82', '#a0abc0', '#d5dcea', '#ffffff'], seed: 9 },
  { name: '삐끗 감람석', desc: '똑바로 놓아도 어딘가 기우뚱한 연두 돌', palette: ['#262a0c', '#59621b', '#98a636', '#d0da7c', '#faffd8'], seed: 10 },
  { name: '흑역사 갈철석', desc: '오래될수록 이야깃거리가 되는 갈색 돌', palette: ['#24150d', '#50321f', '#865a3a', '#be9670', '#f0dcc2'], seed: 4 },
]
