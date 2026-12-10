"""Memisahkan prototipe satu-file (index.html) menjadi CSS, shell HTML, dan engine JS
untuk aplikasi Next.js. Jalankan: python3 scripts/extract-engine.py <path/index.html>"""
import re, sys, json, pathlib

src = pathlib.Path(sys.argv[1]).read_text()
root = pathlib.Path(__file__).resolve().parent.parent

head = src[:src.index('<body>')]
body = src[src.index('<body>') + 6: src.rindex('</body>')]

# ---------- CSS ----------
styles = re.findall(r'<style>(.*?)</style>', src, flags=re.S)
css = '\n'.join(s.strip() for s in styles)
css += '\n.rk-guest #thBtn{display:none}\n'
(root / 'public/rangkai/rangkai.css').write_text(css)

# ---------- JS ----------
scripts = re.findall(r'<script>(.*?)</script>', src, flags=re.S)
stack_js = scripts[0].strip() if len(scripts) > 1 else ''
js = scripts[-1].strip()

def rep(a, b, n=1):
    global js
    c = js.count(a)
    assert c == n, (a[:90], c)
    js = js.replace(a, b)

boot = ("const BOOT=window.RK_BOOT||{mode:'studio'};const MODE=BOOT.mode||'studio';const API=window.RK_API||null;"
        "const NS=BOOT.inv?'@'+BOOT.inv.slug:'';document.body.classList.add('rk-'+MODE);")
assert js.startswith('{')
js = '{\n' + boot + '\n' + js[1:]
rep("localStorage.getItem(k)", "localStorage.getItem(k+NS)")
rep("localStorage.setItem(k,JSON.stringify(v))", "localStorage.setItem(k+NS,JSON.stringify(v))")

# data awal dari server
rep("let D=migrate(LS.get('rk_data',null));",
    "let D=migrate(MODE==='studio'?null:BOOT.data);if(BOOT.inv){D.plan=BOOT.inv.plan}")
rep("let curT=byId(LS.get('rk_preview',null)||D.theme);",
    "let curT=byId((MODE==='studio'&&LS.get('rk_preview',null))||D.theme);")
rep("if(!LS.get('rk_preview',null))curT=byId(D.theme);", "curT=byId(D.theme);")

# tombol "Pakai" tema di katalog: lanjut ke dashboard
rep("document.addEventListener('click',e=>{const u=e.target.closest('[data-use]');if(u){",
    "document.addEventListener('click',e=>{const u=e.target.closest('[data-use]');if(u&&MODE==='studio'){location.href='/dashboard?theme='+encodeURIComponent(u.dataset.use);return}if(u){")

# simpan otomatis ke database
rep("svT=setTimeout(()=>{LS.set('rk_data',D);$('#sv').textContent='Tersimpan otomatis di perangkat ini'},500)",
    "svT=setTimeout(async()=>{if(API&&MODE==='builder'){try{await API.saveDraft(D);$('#sv').textContent='Draf tersimpan'}catch(e){$('#sv').textContent='Gagal menyimpan: '+(e.message||'cek koneksi')}}else{LS.set('rk_data',D);$('#sv').textContent='Tersimpan otomatis di perangkat ini'}},900)")
rep("sync();LS.set('rk_data',D);drawWz();renderPhone();toast('Formulir dikosongkan');",
    "sync();autosave();drawWz();renderPhone();toast('Formulir dikosongkan');")

# pembayaran saat memilih paket
rep("if(d.plan){D.plan=d.plan;",
    "if(d.plan&&API&&MODE==='builder'){if(d.plan===D.plan||d.plan==='lembar'){toast(d.plan===D.plan?'Paket ini sudah aktif':'Paket aktif tidak diturunkan dari sini');return}b.disabled=true;try{const r=await API.checkout(d.plan,(($('#promoIn')||{}).value||'').trim());if(r&&r.url){location.href=r.url;return}if(r&&r.activated){toast(r.message);setTimeout(()=>location.reload(),1600);return}toast((r&&r.message)||'Pembayaran belum tersedia')}catch(e){toast(e.message||'Gagal membuat pembayaran')}b.disabled=false;return}\n if(d.plan){D.plan=d.plan;")
rep("Harga contoh. Pembayaran belum tersambung di versi ini.",
    "${MODE==='builder'?'Paket aktif: <b>'+esc(D.plan)+'</b>. Pilih paket lain untuk membayar; fitur terbuka otomatis setelah pembayaran berhasil.':'Harga contoh.'}")

# unggah file ke Supabase Storage
rep("const putImg=async(f,max,png)=>{const{c,b}=await shrink(f,max,.82,png?'image/png':'image/jpeg');if(assets){try{const a=await assets.upload(b);return '/_blob/'+a.id}catch(_){}}",
    "const putImg=async(f,max,png)=>{const{c,b}=await shrink(f,max,.82,png?'image/png':'image/jpeg');if(API&&MODE==='builder'){return await API.upload(b,png?'png':'jpg')}")
rep("let url='';if(assets){try{const a=await assets.upload(f);url='/_blob/'+a.id}catch(_){}}",
    "let url='';if(API&&MODE==='builder'){url=await API.upload(f,(f.name.split('.').pop()||'mp3').toLowerCase())}")

# link undangan per pasangan + nama tamu di link
rep("const inviteURL=()=>location.href.split('#')[0]+'#undangan';",
    "const BASE=()=>BOOT.inv?location.origin+'/'+BOOT.inv.slug:location.href.split('#')[0];const inviteURL=()=>BOOT.inv?BASE():BASE()+'#undangan';")
rep("const camURL=()=>location.href.split('#')[0]+'#kamera';", "const camURL=()=>BASE()+'#kamera';")
rep(".replaceAll('{link}',inviteURL());", ".replaceAll('{link}',BOOT.inv?inviteURL()+'?to='+encodeURIComponent(n):inviteURL());")
rep("const guestName=()=>LS.get('rk_guest','')||'Bapak/Ibu/Saudara/i';",
    "const TO=(new URLSearchParams(location.search).get('to')||'').slice(0,40);if(TO&&MODE==='guest'&&!LS.get('rk_guest',''))LS.set('rk_guest',TO);const guestName=()=>TO||LS.get('rk_guest','')||'Bapak/Ibu/Saudara/i';")

# status pemilik
rep("let db=null,usr=null,assets=null,me=null,owner=false,canEd=false;",
    "let db=null,assets=null,me=null,owner=!!BOOT.isOwner,canEd=MODE==='builder';")

# terbitkan
i = js.index("const save=async()=>{"); j = js.index("\n", i)
js = js[:i] + ("const save=async()=>{sync();if(API&&MODE==='builder'){try{await API.publish(D,D.cam.reveal==='live'?null:revealDate());toast('Undangan diterbitkan. Link siap dibagikan.')}catch(e){toast(e.message||'Gagal menerbitkan')}}"
               "else{LS.set('rk_data',D);toast('Tersimpan di perangkat ini')}renderInv()};") + js[j:]

# RSVP
rep(" if(db){try{await db.collection('wishes').doc('w'+w.ts+Math.random().toString(36).slice(2,6)).set({...w,uid:me||gid});toast('Terima kasih, ucapan terkirim');e.target.msg.value='';return}catch(_){}}",
    " if(API&&MODE==='guest'){try{await API.addWish(w);await loadWishes();toast('Terima kasih, ucapan terkirim');e.target.msg.value=''}catch(err){toast(err.message||'Gagal mengirim, coba lagi')}return}")

# kamera: kontrol pemilik & unggah foto
rep("const ownCtl=(owner||!db)?", "const LIVE=API&&MODE==='guest';const ownCtl=(owner||!LIVE)?")
rep("${db?'Hanya pemilik undangan yang melihat kontrol ini.':'Mode pratinjau: kontrol ini hanya berlaku di layar Anda.'}",
    "${LIVE?'Hanya pemilik undangan yang melihat kontrol ini.':'Mode pratinjau: kontrol ini hanya berlaku di layar Anda.'}")
rep("  if(db&&assets){try{const a=await assets.upload(b);await db.collection('photos').doc(k).set({k,asset:a.id,uid:myId(),name:LS.get('rk_guest','Tamu'),at:Date.now()});",
    "  if(API&&MODE==='guest'){try{await API.addPhoto(b,LS.get('rk_guest','Tamu'));await loadPhotos();")
rep("if(db&&owner){const v=revealed()?Date.now()+864e5:Date.now();try{await db.doc('config/event').set({revealAt:v})}catch(_){toast('Gagal menyimpan')}}",
    "if(API&&owner&&MODE==='guest'){const v=revealed()?Date.now()+864e5:Date.now();try{await API.setReveal(v);revealAt=v;peek=false;renderCam()}catch(_){toast('Gagal menyimpan')}}")
rep("if(db&&owner){try{await db.doc('config/event').set({revealAt:v});toast('Jam pengungkapan disimpan')}catch(_){toast('Gagal menyimpan')}}",
    "if(API&&owner&&MODE==='guest'){try{await API.setReveal(v);revealAt=v;renderCam();toast('Jam pengungkapan disimpan')}catch(_){toast('Gagal menyimpan')}}")

rep("location.hash!=='#undangan'", "(location.hash||'#'+DEFV)!=='#undangan'", 2)
# router per mode
rep("const route=()=>{const h=(location.hash||'#home').slice(1);const v=['home','tema','harga','buat','undangan','kamera'].includes(h)?h:(h==='kamera-info'?'home':'home');",
    "const VIEWS={studio:['home','tema','harga','undangan','kamera'],builder:['buat','undangan','kamera'],guest:['undangan','kamera']}[MODE];const DEFV={studio:'home',builder:'buat',guest:'undangan'}[MODE];\n"
    "const route=()=>{const h=(location.hash||'#'+DEFV).slice(1);const v=VIEWS.includes(h)?h:DEFV;")

# data bersama: ganti blok claude.use dengan Supabase
i = js.index("/* ---------- shared data ---------- */"); j = js.rindex("}")
js = js[:i] + """/* ---------- shared data (Supabase) ---------- */
const loadWishes=async()=>{if(!API||!BOOT.inv)return;try{wishes=await API.listWishes();drawWishes()}catch(_){}};
const loadPhotos=async()=>{if(!API||!BOOT.inv)return;try{photos=await API.listPhotos();if(location.hash==='#kamera')renderCam()}catch(_){}};
if(API&&BOOT.inv&&MODE==='guest'){revealAt=BOOT.inv.reveal_at&&D.cam.reveal!=='live'?Date.parse(BOOT.inv.reveal_at):null;API.ready.then(u=>{me=u;loadWishes();loadPhotos()});setInterval(()=>{if(document.hidden)return;if(location.hash==='#kamera')loadPhotos();else loadWishes()},20000)}
if(MODE==='builder')$('#saveNote').textContent='Isi setiap bagian. Draf tersimpan otomatis; tekan Simpan & terbitkan di langkah terakhir.';
""" + js[j:]

js = js.replace('href="#buat"', 'href="/dashboard"')
js = '/* Rangkai engine: dihasilkan oleh scripts/extract-engine.py dari prototipe */\n' + stack_js + '\n' + js
(root / 'public/rangkai/engine.js').write_text(js)

# ---------- shell HTML ----------
shell = re.sub(r'<style>.*?</style>', '', body, flags=re.S)
shell = re.sub(r'<script>.*?</script>', '', shell, flags=re.S).strip()
for a, b in [('href="#home"', 'href="/#home"'), ('href="#tema"', 'href="/#tema"'), ('href="#harga"', 'href="/#harga"'),
             ('href="#kamera-info"', 'href="/#kamera-info"'), ('href="#buat"', 'href="/dashboard"')]:
    shell = shell.replace(a, b)
shell = shell.replace('Undangan digital, tema, dan kamera tamu. Semua data di halaman ini adalah contoh.',
                      'Undangan digital, tema, dan kamera tamu.')
shell = re.sub(r'\n\s*\n', '\n', shell)
(root / 'lib/shell.ts').write_text('// Dihasilkan oleh scripts/extract-engine.py. Jangan diedit manual.\nexport const SHELL = ' + json.dumps(shell, ensure_ascii=False) + ';\n')
print('css', len(css), 'js', len(js), 'shell', len(shell))
