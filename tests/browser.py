"""Test the built file:// workbench in offline Chromium, not a mock DOM.
Install playwright + chromium separately. Optional environment: CHROMIUM_PATH,
AXE_PATH and SCREENSHOTS=1 to regenerate the product captures.
"""
from pathlib import Path
import json, os, tempfile
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
page_url=(root/"index.html").as_uri()
checks=0
def check(value, label):
    global checks
    assert value, label
    checks+=1

def run():
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as scratch:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH") or None,
            args=["--disable-dev-shm-usage","--disable-background-networking"])
        ctx=browser.new_context(offline=True,viewport={"width":1280,"height":960},accept_downloads=True)
        pg=ctx.new_page()
        errors=[]; network=[]; axe_runs=[]
        pg.on("pageerror",lambda e: errors.append(str(e)))
        pg.on("request",lambda r: network.append(r.url) if r.url.startswith(("http://","https://","ws://","wss://")) else None)
        pg.goto(page_url,wait_until="load")
        def get(id): return pg.locator("#"+id)
        def click(id): get(id).click()
        def txt(id): return get(id).inner_text()
        def axe(label):
            lib=os.environ.get("AXE_PATH")
            if lib:
                # Dev-only evaluator on our generated document; the shipped file contains no axe code.
                pg.evaluate(Path(lib).read_text())
                result=pg.evaluate("""async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})""")
                check(not result["violations"],label+": "+str([(r["id"],[(n["target"],n.get("failureSummary","")) for n in r["nodes"]][:4]) for r in result["violations"]]))
                axe_runs.append(label)
        def download(id):
            with pg.expect_download() as info: click(id)
            item=info.value
            tmp=Path(scratch)/item.suggested_filename;item.save_as(tmp)
            return tmp,json.loads(tmp.read_text())
        def apply_raw(name,requests,responses):
            click("edit");get("case-name").fill(name);get("req").fill(requests);get("res").fill(responses);click("apply")
        check(txt("board-title")=="The crossed batch","startup case")
        check([txt(x) for x in ["m-pairs","m-reorder","m-attn","m-note"]]==["4","3","3","1"],"summary")
        check(get("wires").locator("path").count()==4,"four actual paths")
        check(get("ledger-rows").locator(".entry").count()==7,"all entries including orphan")
        check(pg.evaluate("document.querySelectorAll('script[src],link[rel=stylesheet],iframe').length")==0,"self-contained runtime")
        check(pg.evaluate("document.documentElement.lang")== "en","language")
        if os.environ.get("SCREENSHOTS")=="1":
            pg.screenshot(path=root/"docs/desktop.png")
        axe("desktop")
        # Keyboard-only activation, focus entry and return, modal isolation, Esc.
        get("edit").focus();pg.keyboard.press("Enter");check(get("editor").is_visible(),"open by keyboard")
        check(pg.evaluate("document.activeElement.id")=="case-name","editor starts on named input")
        for _ in range(12):
            pg.keyboard.press("Tab")
            # A native dialog may briefly wrap via the document body in some Chromium builds.
            check(pg.evaluate("document.activeElement===document.body||document.querySelector('#editor').contains(document.activeElement)"),"native modal keeps commands inactive")
        axe("editor");pg.keyboard.press("Escape")
        check(not get("editor").is_visible(),"Escape closes modal")
        check(pg.evaluate("document.activeElement.id")=="edit","origin focus restored")
        first=pg.locator('#request-list button').nth(0);first.focus();pg.keyboard.press("Enter")
        check("Request 01" in txt("inspect-title"),"selected request")
        check("paired with reply 3" in txt("inspect-meta"),"exact peer index")
        check(pg.locator(".wire.sel").count()==1 and pg.locator(".wire.dim").count()==3,"hook highlights one wire")
        click("clear-inspect");check(pg.evaluate("document.activeElement.dataset.token")=="q1","inspector returns focus")
        pg.locator('#reply-list button').nth(4).click()
        check("no confirmed pair" in txt("inspect-meta"),"extra reply is selectable")
        click("clear-inspect");pg.get_by_role("button",name="Needs attention",exact=True).click()
        check(get("ledger-rows").locator(".entry").count()==3,"attention filter")
        get("search").fill("net_version");check(get("ledger-rows").locator(".entry").count()==1,"combined filters")
        get("search").fill("nothingshouldmatch");check("No entries" in txt("ledger-rows"),"empty hint")
        get("search").fill("");pg.get_by_role("button",name="Paired",exact=True).click()
        check(get("ledger-rows").locator(".entry").count()==4,"paired filter includes RPC errors")
        rep_path,rep=download("export")
        check(rep["requests"][1]["peer"]==1 and rep["requests"][0]["peer"]==3,"download has typed correlation proof")
        check(rep["requests"][1]["id"]=={"type":"string","value":"7"},"string preserved in report")
        check("FixtureNode" not in rep_path.read_text() and "Not enabled in this fixture" not in rep_path.read_text(),"report excludes payloads")
        case_path,case=download("save");check(case["name"]=="The crossed batch" and "FixtureNode" in case["responseText"],"saved case keeps raw capture")
        click("edit");get("req").fill("[wrong");click("apply")
        check(get("editor").is_visible() and "Requests" in txt("editor-error"),"bad edit doesn't replace the working capture")
        check(txt("board-title")=="The crossed batch","previous case intact")
        get("demo").select_option("1");click("apply")
        check(txt("board-title")=="Two calls, one ID" and txt("m-pairs")=="1","demo can be switched")
        check(get("ledger-rows").locator(".badge.ambiguous").count()==3,"ambiguity shown on all ambiguous rows")
        get("file").set_input_files(str(rep_path));get("status").filter(has_text="not a report").wait_for()
        check(txt("board-title")=="Two calls, one ID","invalid file leaves capture intact")
        get("file").set_input_files(str(case_path));get("board-title").filter(has_text="The crossed batch").wait_for()
        check(txt("case-label")=="Imported case","file roundtrip")
        click("edit");get("demo").select_option("2");click("apply")
        check("No replies" in txt("reply-list") and txt("m-attn")=="0","notification-only batch")
        click("edit");get("res").fill("");click("apply");check(txt("m-note")=="2","blank reply capture")
        malicious='<em id="bad-node">typed only</em>'
        rq=json.dumps([{"jsonrpc":"2.0","id":malicious,"method":malicious}])
        rp=json.dumps([{"jsonrpc":"2.0","id":malicious,"result":True}])
        apply_raw("Angle brackets",rq,rp)
        check(pg.locator("#bad-node").count()==0 and malicious in get("request-list").inner_text(),"untrusted text rendered literally")
        check(txt("m-pairs")=="1","punctuation in IDs supported")
        # Renders and filters a large file without adding thousands of buttons.
        many=[{"jsonrpc":"2.0","id":i,"method":"case_"+str(i)} for i in range(102)]
        replies=[{"jsonrpc":"2.0","id":i,"result":False} for i in reversed(range(102))]
        apply_raw("Large offline fixture",json.dumps(many),json.dumps(replies))
        check(get("request-list").locator("button").count()==8 and get("wires").locator("path").count()==0,"offwindow pairs not invented")
        check("First 8" in txt("window-note") and txt("m-pairs")=="102","full capture retained")
        check(get("ledger-rows").locator(".entry").count()==25 and txt("page-label")=="1 / 5","pagination initial")
        click("next");check(txt("page-label")=="2 / 5","next page");click("prev");check(txt("page-label")=="1 / 5","previous page")
        get("search").fill("case_101");check(get("ledger-rows").locator(".entry").count()==1,"out-of-window lookup")
        get("ledger-rows").locator(".entry").click();check("paired with reply 1" in txt("inspect-meta"),"offwindow peer inspection");click("clear-inspect")
        get("file").set_input_files(str(case_path));get("board-title").filter(has_text="The crossed batch").wait_for()
        for width in [320,336,360,375,390,412,440,480,540,590,591,640,720,768,820,821,900,1024,1152,1280,1440,1600]:
            pg.set_viewport_size({"width":width,"height":850})
            check(pg.evaluate("document.documentElement.scrollWidth<=innerWidth"),f"horizontal fit at {width}")
            check(get("edit").is_visible() and get("m-pairs").is_visible(),f"core controls at {width}")
        pg.set_viewport_size({"width":375,"height":812})
        pg.evaluate("window.scrollTo(0,0)")
        if os.environ.get("SCREENSHOTS")=="1":
            # Reload the built-in demo so the public capture describes the initial state, not an import.
            pg.reload();pg.screenshot(path=root/"docs/mobile.png")
        axe("narrow")
        click("edit");check(pg.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth"),"editor fits on small screens")
        axe("narrow editor");click("cancel")
        check(not errors,"no JS errors: "+str(errors));check(not network,"no network initiated: "+str(network))
        phone=browser.new_context(is_mobile=True,has_touch=True,device_scale_factor=2,viewport={"width":393,"height":852},offline=True)
        mobile=phone.new_page();mobile.goto(page_url)
        mobile.locator('.port[data-token="q2"]').tap()
        check("paired with reply 1" in mobile.locator("#inspect-meta").inner_text(),"touch selects the crossed string-ID route")
        mobile.locator("#clear-inspect").tap();mobile.locator("#edit").tap()
        check(mobile.locator("#editor").is_visible(),"touch can open the input editor")
        mobile.locator("#demo").select_option("1");mobile.locator("#apply").tap()
        check(mobile.locator("#m-pairs").inner_text()=="1","touch can analyze a different capture")
        phone.close()
        print(json.dumps({"checks":checks,"browser":browser.version,"axeContexts":axe_runs,"viewports":22,"httpRequests":len(network),"pageErrors":len(errors)},indent=2))
        ctx.close();browser.close()

if __name__=="__main__":run()
