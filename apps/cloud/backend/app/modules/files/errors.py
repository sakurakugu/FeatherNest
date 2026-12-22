"""文件服务的协议无关错误。"""


class FileError(Exception):
    """由协议入口转换为对应错误响应。"""

    def __init__(self, message: str, status_code: int = 409):
        super().__init__(message)
        self.status_code = status_code


class FileLocked(FileError):
    """目标或其子树存在写锁。"""

    def __init__(self):
        super().__init__("资源已被锁定", 423)
