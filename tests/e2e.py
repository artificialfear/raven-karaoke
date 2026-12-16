"""Host + big screen + students, against the real Code.gs (mocked sheet) and a fake YouTube player.
Run: python3 tests/e2e.py    Screenshots: tests/shots/"""
import os, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SH=R+'/tests/shots'; os.makedirs(SH,exist_ok=True)
B='http://localhost:8099/'; API='http://localhost:8099/exec'; Q='?api='+API; bad=[]
def ck(c,m):
    print(('  ok   ' if c else '  FAIL ')+m); c or bad.append(m)
def wait(f,s=15):
    e=time.time()+s
    while time.time()<e:
        if f(): return True
        time.sleep(.15)
    return False
srv=subprocess.Popen(['node',R+'/tests/server.js','8099'],stdout=subprocess.DEVNULL)
srv2=subprocess.Popen(['node',R+'/tests/server.js','8098'],stdout=subprocess.DEVNULL)
time.sleep(1)
try:
  key=urllib.request.urlopen(B+'__key').read().decode(); yt=open(R+'/tests/fake-yt.js').read()
  with sync_playwright() as p:
    br=p.chromium.launch(channel='chromium'); errs=[]
    def ctx(**k):
        c=br.new_context(**k); c.route('https://www.youtube.com/**',lambda r:r.fulfill(body=yt,content_type='text/javascript')); c.on('page',lambda g:g.on('pageerror',lambda e:errs.append(str(e)))); return c
    hc=ctx(viewport={'width':1280,'height':800}); h=hc.new_page(); h.goto(B+'host.html'+Q)
    h.fill('#key','wrong'); h.click('#keySave'); ck(wait(lambda:"isn't right" in h.inner_text('#net')),'wrong key is refused')
    h.fill('#key',key); h.click('#keySave'); ck(wait(lambda:'is on' in h.inner_text('#net')),'host connects')
    hc.add_init_script("window.SND=[];HTMLMediaElement.prototype.play=function(){SND.push(this.id);return Promise.resolve()}"); h.reload(); wait(lambda:'is on' in h.inner_text('#net'))
    with hc.expect_page() as pi: h.click('#openStage')
    s=pi.value; s.set_viewport_size({'width':1600,'height':900}); s.click('#go'); s.wait_for_selector('#lobby.on'); code=h.inner_text('#code')
    ck(s.inner_text('#lCode')==code,'big screen shows the code'); s.wait_for_timeout(300); s.screenshot(path=SH+'/stage-empty.png')
    # an older host tab must step aside (it used to hide the join code on the big screen)
    h2=hc.new_page(); h2.goto(B+'host.html'+Q); ck(wait(lambda:h.is_visible('#asleep')) and not h2.is_visible('#asleep'),'newest host tab takes over, older one steps aside')
    h2.evaluate("RKHOST.O.key='';"); h2.click('#openLine'); h2.click('#openLine'); ck(wait(lambda:not s.is_visible('#lJoin')),'no key means no code on the big screen')
    h.click('#asleep .btn'); ck(wait(lambda:h2.is_visible('#asleep')),'the old tab can take back over')
    ck(wait(lambda:s.is_visible('#lJoin') and s.inner_text('#lCode')==code),'the remembered key brings the code back to the big screen')
    s.evaluate("new BroadcastChannel('raven-karaoke').postMessage({t:'hello'})"); s.wait_for_timeout(1500); ck(s.is_visible('#lJoin'),'and it stays there'); h2.close()
    h.evaluate("localStorage.setItem('rk2_opts','{}')"); h.reload(); ck(wait(lambda:'is on' in h.inner_text('#net')),'the saved key survives another tab erasing the settings')
    s.evaluate("new BroadcastChannel('raven-karaoke').postMessage({t:'view',phase:'ready',now:null,q:[],more:0,code:'OLD1',open:false,join:'x',url:'x',cap:120})"); s.wait_for_timeout(500); ck(s.is_visible('#lJoin') and s.inner_text('#lCode')==code,'a leftover old-version tab is ignored')
    def student(name,song,vp=(820,1180),transport=''):
        c=ctx(viewport={'width':vp[0],'height':vp[1]},has_touch=True); g=c.new_page(); g.goto(B+'?c='+code+'&api='+API+transport); g.wait_for_selector('.song')
        g.fill('#find',song); g.locator('.song:not([disabled])').first.click(); g.fill('#name',name); return g
    x=student('Elf','hippo'); x.fill('#find',''); x.get_by_text('Christmas & Winter').click(); ck(x.locator('.song').count()==25,'Christmas & Winter shows 25 songs'); x.screenshot(path=SH+'/student-christmas.png')
    a=student('Ava M','golden'); a.fill('#find',''); a.screenshot(path=SH+'/student-pick.png'); a.click('#send'); a.wait_for_selector('.ticket .big')
    ck(wait(lambda:'Ava M' in h.inner_text('#now')),'songbook request joins the line by itself')
    b=student('The Trio','shake it',(390,780),'&transport=jsonp'); b.screenshot(path=SH+'/student-phone.png'); b.click('#send'); ck(wait(lambda:'The Trio' in h.inner_text('#line'),20),'blocked-fetch device signs up through the backup route')
    d=student('Hugh Jass','roar'); d.click('#send'); ck(wait(lambda:'Check this name' in h.inner_text('#wait')),'joke name is held for approval'); ck('Hugh' not in s.inner_text('#lobby'),'held name is not on the big screen')
    w=student('Leo','firework'); w.fill('#wTitle','Some New Song'); w.fill('#wArtist','Artist'); w.click('#wGo'); w.fill('#name','Leo'); w.click('#send'); ck(wait(lambda:'Some New Song' in h.inner_text('#wait')),'write-in is held')
    h.screenshot(path=SH+'/host-waiting.png',full_page=True)
    r=h.locator('#wait .act',has_text='Roar'); r.get_by_text('No',exact=True).click(); ck(wait(lambda:'taken out' in d.inner_text('#vTicket')),'turned-down student is told')
    r=h.locator('#wait .act',has_text='Some New Song'); r.locator('input').nth(1).fill('https://youtu.be/abcdefghijk?t=3'); r.get_by_text('Add to line').click(); ck(wait(lambda:'Leo' in h.inner_text('#line')),'write-in is checked and joins the line')
    ck(wait(lambda:'#1' in a.inner_text('#vTicket')),'student sees their place'); a.screenshot(path=SH+'/student-ticket.png')
    h.fill('#aName','Coach'); h.fill('#aSong','Sweet Caroline - Neil Diamond'); h.click('#add .btn'); ck('Coach' in h.inner_text('#line'),'host adds a singer')
    s.wait_for_timeout(300); s.screenshot(path=SH+'/stage-lobby.png'); h.screenshot(path=SH+'/host-line.png',full_page=True)
    h.get_by_text('Start this act').click(); s.wait_for_selector('#intro.on'); s.wait_for_timeout(2600); s.screenshot(path=SH+'/stage-intro.png')
    s.wait_for_selector('#sing.on',timeout=9000); ck(wait(lambda:'Now singing' in h.inner_text('#now')),'song starts'); ck(wait(lambda:'on' in a.inner_text('#vTicket')),'student told they are on')
    s.evaluate('window.__rate=20'); s.wait_for_timeout(1500); s.evaluate('window.__rate=0.01'); s.wait_for_timeout(300); s.screenshot(path=SH+'/stage-sing.png'); h.screenshot(path=SH+'/host-live.png')
    ck(h.evaluate('SND.length')>0,'host buttons make the menu sound'); n0=h.evaluate('SND.length')
    t0=s.inner_text('#fTime'); h.get_by_text('+30 seconds').click(); s.wait_for_timeout(500); ck(s.inner_text('#fTime')!=t0,'+30 seconds adds time')
    h.click('#pause'); s.wait_for_timeout(1200); ck(s.evaluate('__yt.s')==2 and 'paused' in h.inner_text('#now'),'pause holds'); h.click('#pause')
    s.evaluate('window.__rate=20'); s.wait_for_selector('#clap.on',timeout=20000); ck(True,'time limit ends the act'); ck(h.evaluate('SND.length')==n0,'no button sounds during a song'); ck(s.evaluate("SND.filter(x=>x=='sndClap').length")==1,'applause plays once'); ck(s.evaluate('__yt.s')!=1,'video is stopped'); s.wait_for_timeout(1700); s.screenshot(path=SH+'/stage-clap.png')
    ck(wait(lambda:'Nice job' in a.inner_text('#vTicket')),'student thanked'); s.evaluate('window.__rate=1')
    # repeat singer goes behind first-timers; taken song blocked
    a.get_by_text('Pick another song').click(); a.fill('#find','golden'); ck(wait(lambda:a.locator('.song[disabled]').count()>=1),'used song shows as taken')
    a.fill('#find','perfect'); a.locator('.song').first.click(); a.fill('#name','Ava M'); a.click('#send'); ck(wait(lambda:'sang already' in h.inner_text('#line')),'second turn is marked')
    n=student('Newbie','jolene'); n.click('#send'); ck(wait(lambda:'Newbie' in h.inner_text('#line'))and h.inner_text('#line').index('Newbie')<h.inner_text('#line').index('Ava M'),'first-timer goes ahead of a repeat singer')
    # podium iPad
    off=lambda g:abs((s.evaluate('Date.now()-__yt.t*1000'))-(g.evaluate('Date.now()-__yt.t*1000')))
    pc=ctx(viewport={'width':1180,'height':820},has_touch=True); g=pc.new_page(); g.goto(B+'podium.html?c='+code+'&api='+API); g.screenshot(path=SH+'/podium-start.png'); g.click('#form .btn')
    ck(wait(lambda:'Up next' in g.inner_text('#cover') and 'Shake It Off' in g.inner_text('#cover')),'podium shows the next song'); ck(wait(lambda:g.evaluate("__yt.v=='tCqNQdQDyU4'&&__yt.s==2&&__yt.t<.1")),'podium loads it ahead of time and waits at 0:00'); g.screenshot(path=SH+'/podium-next.png')
    ck('The Trio' not in g.content(),'no student names on the iPad')
    s.wait_for_selector('#lobby.on',timeout=9000); h.get_by_text('Start this act').click(); ck(wait(lambda:'Get ready' in g.inner_text('#cover')),'podium counts down'); g.screenshot(path=SH+'/podium-ready.png')
    s.wait_for_selector('#sing.on',timeout=9000); ck(wait(lambda:g.evaluate('__yt.s')==1 and s.evaluate('__yt.s')==1,4),'words start with the board'); print('       off at start: %d ms'%off(g))
    ck(wait(lambda:off(g)<130 and g.evaluate('__yt.r')==1,14),'podium locks on (%d ms)'%off(g)); ck(not g.is_visible('#cover'),'words are showing')
    g.evaluate('__yt.t-=0.8'); ck(wait(lambda:off(g)<130 and g.evaluate('__yt.r')==1,12),'slips 0.8 s, catches up smoothly'); g.evaluate('__yt.t+=9'); ck(wait(lambda:off(g)<130 and g.evaluate('__yt.r')==1,20),'jumps 9 s, comes back')
    h.click('#pause'); ck(wait(lambda:g.evaluate('__yt.s')==2,8),'pausing the board pauses the iPad'); ck(abs(g.evaluate('__yt.t')-s.evaluate('__yt.t'))<.5,'at the same spot'); s.wait_for_timeout(2500); h.click('#pause'); ck(wait(lambda:g.evaluate('__yt.s')==1 and off(g)<130 and g.evaluate('__yt.r')==1,16),'resumes in step')
    g.click('#tapper'); g.click('#early'); g.click('#early'); ck(wait(lambda:200<off(g)<400 and g.evaluate('__yt.r')==1,12),'Words sooner moves them 0.3 s'); g.screenshot(path=SH+'/podium-sing.png'); g.click('#tapper'); g.click('#late'); g.click('#late')
    g.reload(); g.click('#form .btn'); ck(wait(lambda:g.evaluate('window.__yt&&__yt.s==1') and off(g)<130 and g.evaluate('__yt.r')==1,22),'iPad reloaded mid-song catches up')
    h.get_by_text('Stop now').click(); ck(wait(lambda:g.is_visible('#cover'),8),'Stop now covers the words'); h.get_by_text('Back in line').click()
    h.evaluate("(()=>{const S=RKHOST.S;S.q.sort((a,b)=>(b.name=='The Trio')-(a.name=='The Trio'))})()")
    # bad first video -> backup
    s.evaluate("window.__bad=['tCqNQdQDyU4']"); s.wait_for_selector('#lobby.on',timeout=9000); h.get_by_text('Start this act').click(); ck(wait(lambda:s.evaluate("__yt.v=='lbcmfOjBDjM'&&__yt.s==1"),14),'broken video switches to its backup')
    h.get_by_text('Stop now').click(); s.wait_for_selector('#lobby.on'); ck(s.evaluate('__yt.s')!=1,'Stop now kills it at once'); ck(s.is_visible('#lJoin'),'join code is back after Stop now'); h.get_by_text('Start again').click(); ck(wait(lambda:'Now singing' in h.inner_text('#now'),14),'can start the same act again')
    h.reload(); ck(wait(lambda:'The Trio' in h.inner_text('#now') and 'Coach' in h.inner_text('#line')),'refreshing the host keeps the line')
    h.get_by_text('Back in line').click(); ck(h.evaluate("RKHOST.S.now===null"),'act can go back in line')
    h.click('#newSession'); h.click('#newSession'); ck(wait(lambda:h.inner_text('#code')!=code) and h.evaluate('RKHOST.S.q.length')==0,'new group clears the line'); ck(wait(lambda:n.is_visible('#vCode'),15),'old group is sent back to the code screen'); ck(wait(lambda:g.evaluate('RKPOD.code')==h.inner_text('#code'),20),'podium follows the new group by itself')
    # song tester
    h.evaluate("window.__bad=['fQ7Bt10jUfM','wyjolE8cpVU'];window.__stall={'SGJwit9tjpk':1}"); h.click('#test'); ck(wait(lambda:'use the backup' in h.inner_text('#testMsg'),280),'song test finishes'); print('      ',h.inner_text('#testMsg')); ck(h.evaluate("RKHOST.O.hide.join()")=='soda-pop' and h.evaluate("RKHOST.O.alt.golden")==1,'test hides dead songs and uses backups')
    for g,nm in((h,'host'),(a,'student'),(g,'podium')): ck(g.evaluate('document.documentElement.scrollWidth<=innerWidth'),nm+' page does not scroll sideways')
    h.click('#theme'); h.screenshot(path=SH+'/host-dark.png')
    # no backend at all
    z=ctx().new_page(); z.route('**/config.js*',lambda r:r.fulfill(body="window.KARAOKE_CONFIG={api:''}",content_type='text/javascript')); z.goto(B+'host.html'); ck("isn't connected" in z.inner_text('#net'),'host works without the sheet'); z.fill('#aName','Solo'); z.fill('#aSong','roar'); z.click('#add .btn'); ck('Solo' in z.inner_text('#now'),'and can still add singers')
    ck(not errs,'no page errors '+str(errs[:3]))
finally: srv.kill(); srv2.kill()
print('FAILED: '+'; '.join(bad) if bad else 'ALL PASSED'); raise SystemExit(bool(bad))
