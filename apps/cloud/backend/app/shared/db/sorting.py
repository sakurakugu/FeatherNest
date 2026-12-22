"""跨模块共用的数据库中文自然排序。"""

from sqlalchemy import SQLColumnExpression, collate
from sqlalchemy.sql.elements import BinaryExpression


def 中文自然排序(表达式: SQLColumnExpression[str]) -> BinaryExpression[str]:
    """按中文拼音和数值比较文本，忽略大小写与重音差异。"""
    return collate(表达式, "file_name_zh")
