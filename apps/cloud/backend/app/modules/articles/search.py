"""文章搜索条件服务。"""

from __future__ import annotations

from sqlalchemy import or_

from app.modules.users.models import 用户
from app.modules.articles.models import 博客发布


def 构建文章搜索条件(search: str | None, user: 用户 | None = None):
    """构建文章搜索条件，登录与否都匹配标题、摘要和正文。"""
    del user
    normalized_search = (search or "").strip()
    if not normalized_search:
        return None

    keyword = f"%{normalized_search}%"
    return or_(
        博客发布.title.ilike(keyword),
        博客发布.excerpt.ilike(keyword),
        博客发布.content.ilike(keyword),
    )
