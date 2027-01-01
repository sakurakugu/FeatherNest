"""数据库模型注册入口。"""

from app.modules.announcements import models as announcements_models  # noqa: F401
from app.modules.ai_chat import models as ai_chat_models  # noqa: F401
from app.modules.auth import credential_models as auth_credential_models  # noqa: F401
from app.modules.auth import device_models as auth_device_models  # noqa: F401
from app.modules.articles import models as articles_models  # noqa: F401
from app.modules.bills import models as bills_models  # noqa: F401
from app.modules.comments import models as comments_models  # noqa: F401
from app.modules.materials import models as materials_models  # noqa: F401
from app.modules.feed import models as feed_models  # noqa: F401
from app.modules.files import git_models as git_models  # noqa: F401
from app.modules.files import models as files_models  # noqa: F401
from app.modules.friend_links import models as friend_links_models  # noqa: F401
from app.modules.media import models as media_models  # noqa: F401
from app.modules.media import source_models as media_source_models  # noqa: F401
from app.modules.notifications import models as notifications_models  # noqa: F401
from app.modules.scheduled_tasks import models as scheduled_tasks_models  # noqa: F401
from app.modules.site import models as site_models  # noqa: F401
from app.modules.moments import models as moments_models  # noqa: F401
from app.modules.music import models as music_models  # noqa: F401
from app.modules.sponsor import models as sponsor_models  # noqa: F401
from app.modules.stats import models as stats_models  # noqa: F401
from app.modules.system import models as system_models  # noqa: F401
from app.modules.todos import models as todos_models  # noqa: F401
from app.modules.users import models as users_models  # noqa: F401
from app.mcp import models as mcp_models  # noqa: F401
