"""Offline browser smoke tests; requires Python Playwright and Chromium."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000})
    errors=[]
    page.on('pageerror',lambda err: errors.append(str(err)))
    page.on('dialog',lambda dialog: dialog.accept())
    page.goto((root/'prototype/index.html').as_uri())
    page.locator('#mode').select_option('prepared')
    page.locator('#reversals').check()
    page.locator('#begin').click()
    assert 'different card' in page.locator('#error').inner_text()
    ids=['the-emperor','the-fool','the-psyker','the-saint']
    for i,id in enumerate(ids):page.locator(f'#pick-{i}').select_option(id)
    page.locator('#pick-3').select_option(ids[0]);page.locator('#begin').click()
    assert 'different card' in page.locator('#error').inner_text()
    page.locator('#pick-3').select_option(ids[3])
    page.locator('#rev-1').check()
    page.locator('#question').fill('What lies in the shadow of the Valdren Subsector?')
    page.locator('#begin').click()
    assert page.locator('#table .concealed').count()==4
    assert page.locator('#table img').evaluate_all("xs=>xs.every(x=>x.src.endsWith('card-back.png'))")
    page.locator('#next').click()
    assert page.locator('#table .revealed').count()==1
    assert page.locator('#table .card-name').all_text_contents()==['The Emperor']
    page.locator('#table .revealed').click()
    assert page.locator('#inspect').is_visible()
    page.locator('#close-inspect').click()
    page.locator('#next').click()
    assert page.locator('#table img.reverse').count()==1
    assert page.locator('#table .orientation').inner_text()=='Reversed'
    assert page.locator('#table .concealed').count()==2
    for i in range(3):page.locator('#add').click()
    assert page.locator('#clarifiers .concealed').count()==3
    assert page.locator('#add').is_disabled()
    page.locator('#save').click()
    assert 'The Emperor' in page.locator('#archive-body').inner_text()
    assert 'The Psyker' not in page.locator('#archive-body').inner_text()
    page.locator('#toggle-gm').click();assert not page.locator('#gm').is_visible()
    page.screenshot(path='/tmp/sacred-obsidian-player-preview.png',full_page=True)
    page.locator('#toggle-gm').click();assert page.locator('#gm').is_visible()
    page.locator('#end').click();assert page.locator('#setup').is_visible()
    for layout,count in [('one',1),('three',3),('four',4),('five',5)]:
        page.locator('#layout').select_option(layout)
        page.locator('#mode').select_option('random')
        page.locator('#meanings').uncheck()
        page.locator('#begin').click()
        assert page.locator('#table .concealed').count()==count
        for i in range(count):page.locator('#next').click()
        assert page.locator('#next').is_disabled()
        names=page.locator('#table .card-name').all_text_contents()
        assert len(names)==count==len(set(names))
        assert page.locator('#table .card-info').count()==0
        assert page.locator('#table img').evaluate_all('xs=>xs.every(x=>x.complete && x.naturalWidth>0)')
        if layout=='five':
            page.screenshot(path='/tmp/sacred-obsidian-gm-preview.png',full_page=True)
            page.set_viewport_size({'width':390,'height':844})
            assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
            page.screenshot(path='/tmp/sacred-obsidian-mobile-preview.png',full_page=True)
            page.set_viewport_size({'width':1440,'height':1000})
        page.locator('#end').click()
    assert not errors, errors
    browser.close()
print('PASS: all four layouts, prepared input validation, concealment, reveal/inspect, reverse, no-repeat random draw, clarifier cap, revealed-only save, player preview, meanings toggle, all image loads, narrow screen overflow.')
