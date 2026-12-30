import { PixelIcon } from '@/components/pixel-icon'

/* 도트로 찍은 아이콘. 색은 놓인 자리의 글씨 색을 따른다 */

const CLOSE = ['cc.....cc', 'ccc...ccc', '.ccc.ccc.', '..ccccc..', '...ccc...', '..ccccc..', '.ccc.ccc.', 'ccc...ccc', 'cc.....cc']
const BELL = ['.....c.....', '...cccss...', '..cccccss..', '..cccccss..', '..cccccss..', '..cccccss..', '.ccccccsss.', '.ccccccsss.', 'cccccccssss', '...........', '....css....']
const CLOCK = ['...ccccc...', '.cc.....cc.', '.c...c...c.', 'c....c....c', 'c....c....c', 'c....cccc.c', 'c.........c', 'c.........c', '.c.......c.', '.cc.....cc.', '...ccccc...']
const CHAT = ['.ccccccccc.', 'ccccccccccc', 'ccccccccccc', 'ccc.c.c.ccc', 'ccccccccccc', 'ccccccccccc', '.ccccccccc.', '..ccc......', '..cc.......', '..c........']
const SEND = ['.....cc....', '.....ccc...', '.....cccc..', 'cccccccccc.', 'ccccccccccc', 'cccccccccc.', '.....cccc..', '.....ccc...', '.....cc....']

const COLOR = { c: 'currentColor', s: 'var(--muted-foreground)' }

export const CloseIcon = () => <PixelIcon rows={CLOSE} colors={COLOR} dot={2} />
export const BellIcon = () => <PixelIcon rows={BELL} colors={COLOR} dot={2} />
export const ClockIcon = () => <PixelIcon rows={CLOCK} colors={COLOR} dot={2} />
export const ChatIcon = () => <PixelIcon rows={CHAT} colors={COLOR} dot={2} />
export const SendIcon = () => <PixelIcon rows={SEND} colors={COLOR} dot={2} />
