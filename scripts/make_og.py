"""
OG 공유 카드(1200x630) 생성 스크립트.
사용: python3 scripts/make_og.py
필요: Pillow, Noto Sans CJK KR
"""
from PIL import Image, ImageDraw, ImageFont
import os

W, H = 1200, 630
FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
if not os.path.exists(FONT):
    raise SystemExit("Noto Sans CJK KR 폰트를 찾을 수 없습니다.")

def font(size):
    return ImageFont.truetype(FONT, size)

# 배경: 딥 네이비 → 틸 그라데이션
img = Image.new("RGB", (W, H), "#0b1220")
d = ImageDraw.Draw(img)
top = (12, 22, 38)
bottom = (13, 78, 74)
for y in range(H):
    t = y / H
    r = int(top[0] + (bottom[0] - top[0]) * t)
    g = int(top[1] + (bottom[1] - top[1]) * t)
    b = int(top[2] + (bottom[2] - top[2]) * t)
    d.line([(0, y), (W, y)], fill=(r, g, b))

# 은은한 원형 장식
for cx, cy, rad, color in [(1010, 120, 260, (45, 212, 191, 26)), (140, 590, 220, (250, 204, 21, 18))]:
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=color)
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
d = ImageDraw.Draw(img)

# 상단 라벨
label_font = font(26)
d.rounded_rectangle([80, 72, 344, 122], radius=25, fill=(16, 74, 70), outline=(45, 212, 191))
d.text((100, 82), "2026 무료 계산기", font=label_font, fill=(190, 250, 240))

# 메인 타이틀
title_font = font(76)
d.text((80, 160), "내집마련·지원금", font=title_font, fill=(255, 255, 255))
d.text((80, 250), "원클릭 계산기", font=title_font, fill=(94, 234, 212))

# 서브 카피
sub_font = font(32)
d.text((80, 370), "청약 가점 84점 · 대출 한도 · 월세 세액공제", font=sub_font, fill=(214, 232, 240))
d.text((80, 418), "고향사랑기부 혜택까지, 숫자만 넣으면 바로", font=sub_font, fill=(214, 232, 240))

# 하단 4개 칩
chips = ["청약 가점 84점", "대출 한도", "세액공제", "지원금 찾기"]
x = 80
chip_font = font(25)
for c in chips:
    w = d.textlength(c, font=chip_font)
    d.rounded_rectangle([x, 500, x + w + 40, 560], radius=30, fill=(15, 59, 57), outline=(90, 190, 182))
    d.text((x + 20, 512), c, font=chip_font, fill=(235, 248, 250))
    x += w + 58

# 도메인
url_font = font(26)
d.text((80, 585), "dkar5152-spec.github.io/money-calc", font=url_font, fill=(150, 180, 195))

os.makedirs("assets", exist_ok=True)
out = "assets/og-image.png"
img.save(out, "PNG", optimize=True)
print("saved", out, img.size)
