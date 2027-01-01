"""站点运营内容的初始默认值。

这些值仅用于首次建库（迁移种子）和读取不到配置时的兜底；
后台保存后以数据库中的内容为唯一数据来源。

默认值保持通用，不包含任何具体站点的个人专属信息（备案号、版权署名、个人资料、社交链接、
书签与项目等）。这些内容请在后台填写，或在部署后直接写入站点数据库。

字段注释里的「可空」指可以留空字符串、空列表或空值（null 不允许），与 schemas.py 的校验规则一致：
「不可空」的字段留空会被校验拒绝；「可空」的字段留空后前台会按注释隐藏或回退。
"""

from __future__ import annotations

import copy
from typing import Any

# 站点标题：不可空（最长 100 字）；默认使用通用名称，可在后台修改。
默认站点标题 = "FeatherNest"
# 站点描述：可空（最长 500 字）；留空时描述为空。
默认站点描述 = ""

默认站点页脚: dict[str, Any] = {
    # 版权署名：可空；留空时版权行不显示署名。
    "copyright_holder": "",
    # 萌 ICP 备案号：可空；留空时不显示页脚萌 ICP 行。
    "icp": "",
    # 备案列表：可空列表；为空或每项的 ICP、公安备案号都为空时，页脚不显示备案行。
    # 每项字段：domain 可空（为空则不参与域名匹配，仍可能作为默认第一项展示）；
    # icp 可空（为空时不显示 ICP 链接）；police_number 可空（为空时不显示公安备案号）；
    # police_code 可空（与公安备案号配套，为空时公安备案号不生成查询链接）。
    # 备案信息属于各站点自己的数据，默认留空，请在后台添加或直接写入数据库。
    "beian_list": [],
    # 首次运行时间：可空；留空时版权只显示当前年份，运行天数显示为「-」。
    # 填写时必须是 ISO 8601 时间（如 2026-03-26T15:54:00+08:00），按各站点实际填写。
    "started_at": "",
}

默认个人资料: dict[str, Any] = {
    # 头像地址：可空；留空时不显示头像图片。
    "avatar": "",
    # 个人简介：可空；留空时不显示简介，友链页的站点描述为空。
    "bio": "",
    # 邮箱：可空；留空时不显示邮箱入口。
    "email": "",
    # 社交链接：可空列表；每项 name、url 不可空，icon 可空（留空时显示默认链接图标）。
    "links": [],
}

默认横幅: dict[str, Any] = {
    # 横幅主标题：可空；留空时不显示主标题。
    "title": "Hello, 你们好呀!",
    # 打字机欢迎语：可空列表；空数组时不显示打字机文案，每项一行。
    "typewriter_texts": [
        "欢迎来到我的小窝",
        "记录生活，分享技术",
        "愿每一天都充满阳光",
    ],
}

默认许可: dict[str, Any] = {
    # 许可名称：可空；留空时不显示许可协议（站点信息与文章底部都不显示）。
    "name": "CC BY-NC-SA 4.0",
    # 许可链接：可空；留空时只显示许可名称文本，不生成链接。
    "url": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
}

默认书签导航: dict[str, Any] = {
    "page": {
        # 页面标题：可空；留空时不显示页面标题。
        "title": "书签导航",
        # 页面描述：可空；留空时不显示页面描述。
        "description": "收藏常用站点与工具，随用随取",
        # 是否自动获取 favicon：不可空（布尔）；false 时不自动获取。
        "favicon_enabled": True,
        # favicon 接口：可空；留空时不自动获取 favicon（即使 enabled 为 true）。
        "favicon_api": "https://a.favicon.im/{domain}",
    },
    # 分组列表：可空列表；为空时页面显示「书签导航为空」。
    # 分组字段：id、name 不可空（id 需唯一）；icon、desc 可空；weight 为数字（默认 0）；
    # enabled 为布尔（默认 true）。
    # 书签字段：title、url 不可空；desc、icon 可空（icon 为空时走 favicon 或首字母）；
    # weight 为数字（默认 0）；enabled 为布尔（默认 true）。
    # 书签属于各站点自己的运营数据，默认留空，请在后台添加或直接写入数据库。
    "groups": [],
}

默认项目展示: dict[str, Any] = {
    # 项目列表：可空列表；为空时页面显示「暂无项目」。
    # 项目字段：id、title 不可空（id 需唯一）；description、image、status、published 可空
    # （status 为空时卡片不显示状态标签；image 为空时显示占位图；published 为空时不显示日期）；
    # tags 为可空列表；weight 为数字（默认 0）；
    # link 为可空列表，外链的 label、url 不可空、icon 可空。
    # 项目属于各站点自己的运营数据，默认留空，请在后台添加或直接写入数据库。
    "items": [],
}


def 默认站点内容数据() -> dict[str, Any]:
    """返回一份深拷贝的默认站点运营内容（确保可 JSON 序列化）。"""
    return {
        "title": 默认站点标题,
        "description": 默认站点描述,
        "footer": copy.deepcopy(默认站点页脚),
        "profile": copy.deepcopy(默认个人资料),
        "banner": copy.deepcopy(默认横幅),
        "license": copy.deepcopy(默认许可),
        "bookmarks": copy.deepcopy(默认书签导航),
        "projects": copy.deepcopy(默认项目展示),
    }
