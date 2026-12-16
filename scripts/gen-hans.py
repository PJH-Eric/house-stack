#!/usr/bin/env python3
"""由 public/js/locales.js 的繁體原文 key，以 OpenCC（tw2sp，含兩岸用語）產生 public/js/locales-hans.js。
用法：pip install opencc-python-reimplemented && python3 scripts/gen-hans.py
新增 t('…') 字串後，先在 locales.js 補英文，再跑這支；個別用語不理想請寫進 OVERRIDES，不要手改產出檔。"""
import json, os, subprocess, sys, tempfile
import opencc

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OVERRIDES = {  # key -> 手動指定的簡體（前四筆固定既有用語，避免 OpenCC 版本差異改動舊譯文）
    "140 層進入太空，風停了，吊車維持原速。前 10 層有磁吸輔助；150～160 層磁吸逐漸消退，放手後的橫向漂移逐漸增加。看白色預測框，提早放手對準頂樓。160～200 層漂移逐漸加強；200～250 層逐步加入漂移強弱的循環變化。250～333 層，漂移強弱的變化幅度逐步擴大，到 333 層依難度封頂。333～666 層維持這個幅度上限，強弱循環逐步從 12 回合縮短至 8 回合。666～999 層吊車擺幅逐步加入 ±10% 的回合變化；999～1333 層完美容許範圍逐步縮小 15% 後封頂。各效果累加；幼幼班與簡單在 333 層起的新增挑戰幅度減半。": "140 层进入太空，风停了，吊车维持原速。前 10 层有磁吸辅助；150～160 层磁吸逐渐消退，放手后的横向漂移逐渐增加。看白色预测框，提早放手对准顶楼。160～200 层漂移逐渐加强；200～250 层逐步加入漂移强弱的循环变化。250～333 层，漂移强弱的变化幅度逐步扩大，到 333 层依难度封顶。333～666 层维持这个幅度上限，强弱循环逐步从 12 回合缩短至 8 回合。666～999 层吊车摆幅逐步加入 ±10% 的回合变化；999～1333 层完美容许范围逐步缩小 15% 后封顶。各效果累加；幼幼班与简单在 333 层起的新增挑战幅度减半。",
    "線上伺服器設定有誤，目前只能玩單機。": "线上服务器设置有误，目前只能玩单机。",
    "請先離開目前房間": "请先离开当前房间",
    "目前伺服器過載休息中": "目前服务器过载休息中",
    "進階設定": "高级设置",
}
POST = [('缺省', '默认')]  # OpenCC 把「預設」轉成「缺省」，這裡統一改回常用的「默认」

src = os.path.join(ROOT, 'public', 'js', 'locales.js')
with tempfile.TemporaryDirectory() as d:
    tmp = os.path.join(d, 'l.mjs')
    open(tmp, 'w', encoding='utf8').write(open(src, encoding='utf8').read())
    expression = (
        "import('node:url')"
        ".then(({pathToFileURL}) => import(pathToFileURL(process.argv[1]).href))"
        ".then(m => console.log(JSON.stringify(Object.keys(m.EN))))"
    )
    out = subprocess.check_output(['node', '-e', expression, tmp])
keys = json.loads(out)
cc = opencc.OpenCC('tw2sp')
lines = ['/* 简体中文（由 scripts/gen-hans.py 以 OpenCC tw2sp 產生，請勿手改；用語調整寫在該腳本的 OVERRIDES）。 */', 'export const HANS = {']
for k in keys:
    v = OVERRIDES.get(k)
    if v is None:
        v = cc.convert(k.split('|')[0] if '|' in k else k)
        for a, b in POST:
            v = v.replace(a, b)
    lines.append('  %s: %s,' % (json.dumps(k, ensure_ascii=False), json.dumps(v, ensure_ascii=False)))
lines.append('};\n')
open(os.path.join(ROOT, 'public', 'js', 'locales-hans.js'), 'w', encoding='utf8').write('\n'.join(lines))
print('已產生 %d 筆' % len(keys), file=sys.stderr)
