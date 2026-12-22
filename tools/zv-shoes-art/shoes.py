"""四双鞋的图标（16×16，和剑、工具一个画法：左上打光，深色描边），和跑起来脚后跟的小尘土。"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-gift-art'))
from px import *
o = OUT
# ---- 木屐：厚木板、红绳、两个齿
GETA = art([
    '................',
    '................',
    '......oooo......',
    '.....oRRRRo.....',
    '....oRroorRo....',
    '...oRro..orRoo..',
    '..oRroooooorRmo.',
    '.ooRrHhhhhhhRrmo',
    'oHhRhhhhhRRRrhmo',
    'oHhhhhhRRrhhhhmo',
    'omHHHHHHHHHHHmdo',
    'ommmmmmmmmmmmddo',
    '.oHmddooooHmddo.',
    '.ohmdo...ohmdo..',
    '.ohmdo...ohmdo..',
    '.ooooo...ooooo..',
], {'o': o, 'R': '#E5677D', 'r': '#B9445C', 'H': '#FFE2A8', 'h': '#E5B565', 'm': '#B5793C', 'd': '#8A5A2B'})
# ---- 铜扣靴：短靴，铜靴头、铜扣带
COPPER = art([
    '................',
    '...ooooooo......',
    '..oFFfFFfFo.....',
    '..offffffgo.....',
    '..oBbbbbbdo.....',
    '..oBbbbbbdo.....',
    '..oCCcYccko.....',
    '..occYoYkko.....',
    '..oBbbYbbdoo....',
    '..oBbbbbbbddooo.',
    '..oBbbbbbbbbCCco',
    '..oBbbbbbbbCCcko',
    '..obbbbbbbdccko.'.replace('ko.', 'kko'),
    '..oSSSSSSSSSSSSo',
    '..oooossooooooo.',
    '................',
], {'o': o, 'F': '#FFF4DF', 'f': '#E8D7B0', 'g': '#C9B58C', 'B': '#A9713F', 'b': '#8A5530', 'd': '#5C3A22', 'C': '#FFB877', 'c': '#F0A04B', 'k': '#C46F2A', 'Y': '#FFE2A8', 'S': '#4A3020', 's': '#4A3020'})
# ---- 铁掌靴：高筒，铁护胫、铁靴头，鞋底带钉
IRON = art([
    '...oooooooo.....',
    '..oNnnnnnnqo....',
    '..oWWwwwwvqo....',
    '..oWwwwwvvqo....',
    '..oNWwwwvnqo....',
    '..oNnWwvnnqo....',
    '..oNnnvnnnqo....',
    '..oKkkkkkkjo....',
    '..oNnnnnnnqoo...',
    '..oNnnnnnnnWWoo.',
    '..oNnnnnnnWWwwvo',
    '..onnnnnnqWwwvvo',
    '..oVVVVVVVVVVVVo',
    '..ovvvvvvvvvvvvo',
    '...oWo.oWo.oWo..',
    '....o...o...o...',
], {'o': o, 'N': '#667085', 'n': '#4C5569', 'q': '#3A3F4B', 'W': '#FFFFFF', 'w': '#DCE6F0', 'v': '#8D97A8', 'V': '#B9C4D2', 'K': '#D9483B', 'k': '#B9332F', 'j': '#7E2230'})
# ---- 金翅靴：金靴子，脚踝一片白翅膀，红宝石
GOLD = art([
    '.......oooooooo.',
    '.......oYYyyyzo.',
    'oo.....oYyyyyzo.',
    'oWooo..oyyyyzzo.',
    'oLWWWooooyyyyzo.',
    '.oLWWWWWooRrrzo.',
    'oooLLWWWWoRPrzo.',
    'oWWooLWWWoRrrzo.',
    'oLWWWWWWWoyyyzo.',
    '.oLLWWWWWoyyyyoo',
    '..ooLLWWLoyyyYYo',
    '...oooLLooyyyyYo',
    '......ooyyyyyyyo',
    '......oyyyyyyzzo',
    '......oZZZZZZZZo',
    '......oooooooooo',
], {'o': o, 'Y': '#FFF4C2', 'y': '#FFD45C', 'z': '#E5A02C', 'Z': '#B9722A', 'W': '#FFFFFF', 'L': '#A9CBE6', 'R': '#E5677D', 'r': '#B9332F', 'P': '#FFD0C8'})
ICONS = {'shoe_wood': GETA, 'shoe_copper': COPPER, 'shoe_iron': IRON, 'shoe_gold': GOLD}
if __name__ == '__main__':
    A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets/')
    import json
    d = json.load(open(A + 'items.json')); it = Image.open(A + 'items.png').convert('RGBA')
    ref = []
    for n in ['sword_wood', 'sword_copper', 'sword_iron', 'sword_gold', 'kit3', 'boot']:
        f = d['frames']['item_' + n]; ref.append(it.crop((f['x'], f['y'], f['x'] + 16, f['y'] + 16)))
    sheet(list(ICONS.values()) + ref, sys.argv[1], 10, 5, (233, 214, 180, 255))
