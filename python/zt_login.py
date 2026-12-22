import json
import os
import time


def classify(host, items):
    labels = {i['text'] for i in items if i['role'] in ('Text', 'Button', 'Hyperlink', 'CheckBox', 'MenuItem')}
    if labels & {'网络异常', '无法访问此网站', '未连接到互联网', '网络连接失败'}:
        return 'unknown'
    if labels & {'登录/注册', '请登录后查看订单信息', '扫码登录', '下次自动登录', '请重新登录', '登录已过期'}:
        return 'required'
    if host == 'www.zto.com' and labels & {'退出', '退出登录'}:
        return 'signed-in'
    if host == 'kf.zto.com' and '发送' in labels and sum(i['role'] == 'Edit' for i in items) == 1:
        return 'chat-ready'
    return 'unknown'


def verify(path, host, items):
    state = classify(host, items)
    record = dict(state=state, source=host, checkedAt=int(time.time()))
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(f'.{os.getpid()}.tmp')
    temp.write_text(json.dumps(record), encoding='utf-8')
    temp.replace(path)
    if state == 'required':
        raise ValueError('请本人登录中通后继续')
    if state == 'unknown':
        raise ValueError('中通登录或客服状态未知，请检查网络和页面')
    return state
