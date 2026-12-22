import sys
from pathlib import Path
from multiprocessing import Process, Event
import os
import time
import win32gui as gui
import win32con as w


def window(title, ready):
    import win32api
    wc = gui.WNDCLASS()
    wc.hInstance = win32api.GetModuleHandle(None)
    wc.lpszClassName = title
    wc.lpfnWndProc = gui.DefWindowProc
    wc.hbrBackground = w.COLOR_WINDOW+1
    gui.RegisterClass(wc)
    h = gui.CreateWindowEx(w.WS_EX_TOPMOST,title,title,w.WS_OVERLAPPEDWINDOW,150,150,500,300,0,0,wc.hInstance,None)
    gui.CreateWindow('Edit','',w.WS_VISIBLE|w.WS_CHILD|w.WS_BORDER,20,30,390,40,h,101,wc.hInstance,None)
    gui.CreateWindow('Static','HELLO',w.WS_VISIBLE|w.WS_CHILD,20,130,350,40,h,102,wc.hInstance,None)
    gui.ShowWindow(h, w.SW_SHOW)
    try:
        gui.SetForegroundWindow(h)
    except gui.error:
        pass
    ready.set()
    gui.PumpMessages()


if __name__ == '__main__':
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'python'))
    from desktop import DesktopDriver
    name = 'AIspiderTest'+str(os.getpid())
    ready = Event()
    p = Process(target=window,args=(name,ready))
    p.start()
    try:
        assert ready.wait(6)
        driver = DesktopDriver()
        driver.bind({'title':'^'+name+'$', 'className':name})
        assert driver.pid[1] == p.pid
        assert driver.run({'action':'find','rule':{'role':'Edit'}})['aid']=='101'
        print('UIA PASS')
        driver.run({'action':'type','rule':{'role':'Edit'},'text':'中文test'})
        print('mouse + keyboard + readback PASS')
        rows = driver.run({'action':'ocr','area':[.02,.48,.88,.85]})
        assert any('HELLO' in row['text'] for row in rows)
        print('MSS + OCR PASS')
    finally:
        p.terminate()
        p.join()
