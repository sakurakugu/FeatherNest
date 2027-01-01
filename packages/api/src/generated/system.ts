// 此文件由 npm run generate:api 自动生成，请勿手动修改。
export interface paths {
  '/health': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['health_check_api_v1_health_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/capabilities': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8BA4\u8BC1\u80FD\u529B_api_v1_auth_capabilities_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/login': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['login_api_v1_auth_login_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/logout': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u767B\u51FA\u5F53\u524D\u7528\u6237_api_v1_auth_logout_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/browser/sessions': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6D4F\u89C8\u5668\u4F1A\u8BDD_api_v1_auth_browser_sessions_get']
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u5168\u90E8\u6D4F\u89C8\u5668\u4F1A\u8BDD_api_v1_auth_browser_sessions_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/browser/sessions/{session_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6D4F\u89C8\u5668\u4F1A\u8BDD_api_v1_auth_browser_sessions__session_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/credentials': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u8BBF\u95EE\u51ED\u8BC1_api_v1_auth_credentials_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/device/login': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['login_device_api_v1_auth_device_login_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/device/token': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u521B\u5EFA\u684C\u9762\u7AEF\u4EE4\u724C_api_v1_auth_device_token_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/device/logout': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['logout_device_api_v1_auth_device_logout_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/device/sessions': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u8BBE\u5907\u4F1A\u8BDD_api_v1_auth_device_sessions_get']
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u5168\u90E8\u8BBE\u5907\u4F1A\u8BDD_api_v1_auth_device_sessions_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/device/sessions/{session_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u8BBE\u5907\u4F1A\u8BDD_api_v1_auth_device_sessions__session_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/mcp/token': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FAMCP\u4EE4\u724C_api_v1_auth_mcp_token_get']
    put?: never
    post: operations['\u521B\u5EFAMCP\u4EE4\u724C_api_v1_auth_mcp_token_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/mcp/token/{credential_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u540A\u9500MCP\u4EE4\u724C_api_v1_auth_mcp_token__credential_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/oidc/authorize': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['oidc_authorize_api_v1_auth_oidc_authorize_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/oidc/callback': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['oidc_callback_api_v1_auth_oidc_callback_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/qr/start': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u53D1\u8D77\u626B\u7801\u767B\u5F55_api_v1_auth_qr_start_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/qr/poll': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u8F6E\u8BE2\u626B\u7801\u767B\u5F55_api_v1_auth_qr_poll_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/qr/inspect': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u67E5\u770B\u626B\u7801\u767B\u5F55\u8BF7\u6C42_api_v1_auth_qr_inspect_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/qr/approve': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u786E\u8BA4\u626B\u7801\u767B\u5F55_api_v1_auth_qr_approve_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/settings': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8BA4\u8BC1\u8BBE\u7F6E_api_v1_auth_settings_get']
    put: operations['\u4FDD\u5B58\u8BA4\u8BC1\u8BBE\u7F6E_api_v1_auth_settings_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/webdav/credentials': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FAWebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials_get']
    put?: never
    post: operations['\u521B\u5EFAWebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/auth/webdav/credentials/{credential_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664WebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials__credential_id__delete']
    options?: never
    head?: never
    patch: operations['\u4FEE\u6539WebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials__credential_id__patch']
    trace?: never
  }
  '/ai/chat': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['AI\u804A\u5929_api_v1_ai_chat_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/ai/settings': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6AI\u8BBE\u7F6E_api_v1_ai_settings_get']
    put: operations['\u4FDD\u5B58AI\u8BBE\u7F6E_api_v1_ai_settings_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/ai/tool-modules': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6AI\u5DE5\u5177\u6A21\u5757_api_v1_ai_tool_modules_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/ai/models': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u83B7\u53D6AI\u6A21\u578B_api_v1_ai_models_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/ai/test': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6D4B\u8BD5AI\u914D\u7F6E_api_v1_ai_test_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/ai/logs': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6AI\u8C03\u7528\u65E5\u5FD7_api_v1_ai_logs_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/calendar/years/{year}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8282\u5047\u65E5\u65E5\u5386\u5E74\u4EFD_api_v1_calendar_years__year__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/users/me': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['get_me_api_v1_users_me_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['update_me_api_v1_users_me_patch']
    trace?: never
  }
  '/users/owner': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['get_owner_api_v1_users_owner_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/users/me/password': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u4FEE\u6539\u6211\u7684\u5BC6\u7801_api_v1_users_me_password_patch']
    trace?: never
  }
  '/articles/ai/suggest-metadata': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u5EFA\u8BAE\u6587\u7AE0\u5143\u4FE1\u606F_api_v1_articles_ai_suggest_metadata_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/ai/polish-content': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['AI\u6DA6\u8272\u6587\u7AE0\u6B63\u6587_api_v1_articles_ai_polish_content_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/import': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u5BFC\u5165\u6587\u7AE0_api_v1_articles_import_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/{article_id}/images/{image_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6587\u7AE0\u56FE\u7247_api_v1_articles__article_id__images__image_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/all-meta': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['list_all_meta_api_v1_articles_all_meta_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u7AE0_api_v1_articles_get']
    put?: never
    post: operations['\u521B\u5EFA\u6587\u7AE0_api_v1_articles_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/my/list': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6211\u7684\u6587\u7AE0_api_v1_articles_my_list_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/my/categories': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6211\u7684\u6587\u7AE0\u5206\u7C7B_api_v1_articles_my_categories_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/my/{article_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u6211\u7684\u6587\u7AE0_api_v1_articles_my__article_id__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/my/{article_id}/convert/todo': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6587\u7AE0\u8F6C\u5F85\u529E_api_v1_articles_my__article_id__convert_todo_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/my/{article_id}/convert/material': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6587\u7AE0\u8F6C\u8D44\u6599_api_v1_articles_my__article_id__convert_material_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/blog/manage': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u7BA1\u7406\u535A\u5BA2\u5217\u8868_api_v1_articles_blog_manage_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/blog/{article_id}/snapshot': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u9884\u89C8\u535A\u5BA2\u5FEB\u7167_api_v1_articles_blog__article_id__snapshot_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/blog/{article_id}/publish': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u53D1\u5E03\u535A\u5BA2\u5FEB\u7167_api_v1_articles_blog__article_id__publish_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/blog/{article_id}/visibility': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u535A\u5BA2\u53EF\u89C1\u6027_api_v1_articles_blog__article_id__visibility_patch']
    trace?: never
  }
  '/articles/blog/{article_id}/withdraw': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u64A4\u4E0B\u535A\u5BA2_api_v1_articles_blog__article_id__withdraw_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/{slug}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['get_article_api_v1_articles__slug__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/{slug}/view': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['view_article_api_v1_articles__slug__view_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/{slug}/like': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['like_article_api_v1_articles__slug__like_post']
    delete: operations['unlike_article_api_v1_articles__slug__like_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/{slug}/related': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u6587\u7AE0\u76F8\u5173_api_v1_articles__slug__related_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/draft': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u521B\u5EFA\u6587\u7AE0\u8349\u7A3F_api_v1_articles_draft_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/{article_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6587\u7AE0_api_v1_articles__article_id__delete']
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u6587\u7AE0_api_v1_articles__article_id__patch']
    trace?: never
  }
  '/articles/{article_id}/pinned': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u5207\u6362\u6587\u7AE0\u7F6E\u9876_api_v1_articles__article_id__pinned_patch']
    trace?: never
  }
  '/articles/{article_id}/images': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u4E0A\u4F20\u6587\u7AE0\u56FE\u7247_api_v1_articles__article_id__images_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/my/{article_id}/images': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u7AE0\u56FE\u7247_api_v1_articles_my__article_id__images_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/articles/{article_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u6587\u7AE0_api_v1_articles__article_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/categories': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u5206\u7C7B_api_v1_categories_get']
    put?: never
    post: operations['\u521B\u5EFA\u5206\u7C7B_api_v1_categories_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/categories/all': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u5168\u90E8\u5206\u7C7B_api_v1_categories_all_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/categories/{category_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u5206\u7C7B_api_v1_categories__category_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/tags': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6807\u7B7E_api_v1_tags_get']
    put?: never
    post: operations['\u521B\u5EFA\u6807\u7B7E_api_v1_tags_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/tags/all': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u5168\u90E8\u6807\u7B7E_api_v1_tags_all_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/tags/{tag_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6807\u7B7E_api_v1_tags__tag_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/materials/tags': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u8D44\u6599\u6807\u7B7E_api_v1_materials_tags_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/materials': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u8D44\u6599_api_v1_materials_get']
    put?: never
    post: operations['\u521B\u5EFA\u8D44\u6599_api_v1_materials_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/materials/{material_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['get_material_api_v1_materials__material_id__get']
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u8D44\u6599_api_v1_materials__material_id__delete']
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u8D44\u6599_api_v1_materials__material_id__patch']
    trace?: never
  }
  '/materials/{material_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u8D44\u6599_api_v1_materials__material_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/materials/batch/status': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6279\u91CF\u66F4\u65B0\u8D44\u6599\u72B6\u6001_api_v1_materials_batch_status_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/todos/reminder-settings': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u5F85\u529E\u63D0\u9192\u8BBE\u7F6E_api_v1_todos_reminder_settings_get']
    put: operations['\u66F4\u65B0\u5F85\u529E\u63D0\u9192\u8BBE\u7F6E_api_v1_todos_reminder_settings_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/todos/tags': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['list_todo_tags_api_v1_todos_tags_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/todos': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['list_todos_api_v1_todos_get']
    put?: never
    post: operations['create_todo_api_v1_todos_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/todos/{todo_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['delete_todo_api_v1_todos__todo_id__delete']
    options?: never
    head?: never
    patch: operations['update_todo_api_v1_todos__todo_id__patch']
    trace?: never
  }
  '/todos/{todo_id}/toggle-pin': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['toggle_pin_api_v1_todos__todo_id__toggle_pin_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/todos/{todo_id}/complete': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['complete_todo_api_v1_todos__todo_id__complete_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/todos/{todo_id}/uncomplete': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u53D6\u6D88\u5B8C\u6210\u5F85\u529E_api_v1_todos__todo_id__uncomplete_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/todos/{todo_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['restore_todo_api_v1_todos__todo_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/bills/accounts': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8D26\u5355\u8D26\u6237\u5217\u8868_api_v1_bills_accounts_get']
    put?: never
    post: operations['\u521B\u5EFA\u8D26\u5355\u8D26\u6237_api_v1_bills_accounts_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/bills/accounts/{account_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['remove_bill_account_api_v1_bills_accounts__account_id__delete']
    options?: never
    head?: never
    patch: operations['patch_bill_account_api_v1_bills_accounts__account_id__patch']
    trace?: never
  }
  '/bills/categories': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8D26\u5355\u5206\u7C7B\u5217\u8868_api_v1_bills_categories_get']
    put?: never
    post: operations['\u521B\u5EFA\u8D26\u5355\u5206\u7C7B_api_v1_bills_categories_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/bills/categories/{category_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u79FB\u9664\u8D26\u5355\u5206\u7C7B_api_v1_bills_categories__category_id__delete']
    options?: never
    head?: never
    patch: operations['patch_bill_category_api_v1_bills_categories__category_id__patch']
    trace?: never
  }
  '/bills/templates': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8D26\u5355\u6A21\u677F\u5217\u8868_api_v1_bills_templates_get']
    put?: never
    post: operations['\u521B\u5EFA\u8D26\u5355\u6A21\u677F_api_v1_bills_templates_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/bills/templates/{template_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u79FB\u9664\u8D26\u5355\u6A21\u677F_api_v1_bills_templates__template_id__delete']
    options?: never
    head?: never
    patch: operations['patch_bill_template_api_v1_bills_templates__template_id__patch']
    trace?: never
  }
  '/bills/templates/generate': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u751F\u6210\u8D26\u5355\u6A21\u677F\u63A5\u53E3_api_v1_bills_templates_generate_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/bills/records': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8D26\u5355\u8BB0\u5F55\u5217\u8868_api_v1_bills_records_get']
    put?: never
    post: operations['\u521B\u5EFA\u8D26\u5355\u8BB0\u5F55_api_v1_bills_records_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/bills/records/{record_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['remove_bill_record_api_v1_bills_records__record_id__delete']
    options?: never
    head?: never
    patch: operations['patch_bill_record_api_v1_bills_records__record_id__patch']
    trace?: never
  }
  '/bills/summary': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['get_month_summary_api_v1_bills_summary_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/comments/admin': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u7BA1\u7406\u8BC4\u8BBA_api_v1_comments_admin_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/comments/admin/batch': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6279\u91CF\u64CD\u4F5C\u8BC4\u8BBA_api_v1_comments_admin_batch_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/comments/admin/{comment_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u8BC4\u8BBA_api_v1_comments_admin__comment_id__delete']
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u8BC4\u8BBA\u72B6\u6001_api_v1_comments_admin__comment_id__patch']
    trace?: never
  }
  '/comments/admin/{comment_id}/reply': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u56DE\u590D\u8BC4\u8BBA_api_v1_comments_admin__comment_id__reply_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/comments/admin/{comment_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u8BC4\u8BBA_api_v1_comments_admin__comment_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/comments': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u8BC4\u8BBA_api_v1_comments_get']
    put?: never
    post: operations['\u53D1\u8868\u8BC4\u8BBA_api_v1_comments_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/comments/{comment_id}/like': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u70B9\u8D5E\u8BC4\u8BBA_api_v1_comments__comment_id__like_post']
    delete: operations['\u53D6\u6D88\u70B9\u8D5E\u8BC4\u8BBA_api_v1_comments__comment_id__like_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u4ED3\u5E93\u5217\u8868_api_v1_files_protocols_git_get']
    put?: never
    post: operations['\u521B\u5EFA\u4ED3\u5E93_api_v1_files_protocols_git_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git/{repo_id}/enabled': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put: operations['\u8BBE\u7F6E\u4ED3\u5E93\u72B6\u6001_api_v1_files_protocols_git__repo_id__enabled_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git/{repo_id}/tokens': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u751F\u6210\u4EE4\u724C_api_v1_files_protocols_git__repo_id__tokens_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git/{repo_id}/tokens/{token_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u540A\u9500\u4EE4\u724C_api_v1_files_protocols_git__repo_id__tokens__token_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git/{repo_id}/history': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u8BFB\u53D6\u5386\u53F2_api_v1_files_protocols_git__repo_id__history_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git/{repo_id}/bundle': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5BFC\u51FA\u5386\u53F2_api_v1_files_protocols_git__repo_id__bundle_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git/{repo_id}/changes': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u67E5\u770B\u5DEE\u5F02_api_v1_files_protocols_git__repo_id__changes_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/git/{repo_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u5386\u53F2_api_v1_files_protocols_git__repo_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u6587\u4EF6\u534F\u8BAE\u8BBE\u7F6E_api_v1_files_protocols_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/spaces': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u521B\u5EFA\u6587\u4EF6\u7A7A\u95F4_api_v1_files_protocols_spaces_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/spaces/{space_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6587\u4EF6\u7A7A\u95F4_api_v1_files_protocols_spaces__space_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/credentials': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u521B\u5EFAS3\u51ED\u8BC1_api_v1_files_protocols_credentials_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/protocols/credentials/{credential_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u540A\u9500S3\u51ED\u8BC1_api_v1_files_protocols_credentials__credential_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/explorer': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8D44\u6E90\u7BA1\u7406\u5668\u6570\u636E_api_v1_files_explorer_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/explorer/page': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8D44\u6E90\u5206\u9875_api_v1_files_explorer_page_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/search': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u641C\u7D22\u8D44\u6E90_api_v1_files_search_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/trash': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u56DE\u6536\u7AD9\u8D44\u6E90_api_v1_files_trash_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/archive/download': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u4E0B\u8F7D\u5F52\u6863_api_v1_files_archive_download_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u4E0A\u4F20\u6587\u4EF6_api_v1_files_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/folders': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u521B\u5EFA\u6587\u4EF6\u5939_api_v1_files_folders_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/folders/{folder_id}/rename': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u91CD\u547D\u540D\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__rename_patch']
    trace?: never
  }
  '/files/folders/{folder_id}/move': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u79FB\u52A8\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__move_patch']
    trace?: never
  }
  '/files/folders/{folder_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/folders/{folder_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/folders/{folder_id}/purge': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5F7B\u5E95\u5220\u9664\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__purge_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/{file_id}/move': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u79FB\u52A8\u6587\u4EF6_api_v1_files__file_id__move_patch']
    trace?: never
  }
  '/files/{file_id}/rename': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u91CD\u547D\u540D\u6587\u4EF6_api_v1_files__file_id__rename_patch']
    trace?: never
  }
  '/files/{file_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6587\u4EF6_api_v1_files__file_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/{file_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u6587\u4EF6_api_v1_files__file_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/files/{file_id}/purge': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5F7B\u5E95\u5220\u9664\u6587\u4EF6_api_v1_files__file_id__purge_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/types': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u5A31\u7C7B\u578B_api_v1_media_types_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/genres': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u5A31\u5B50\u5206\u7C7B_api_v1_media_genres_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/tags': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u5A31\u6807\u7B7E_api_v1_media_tags_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/personal-tags': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u5A31\u4E2A\u4EBA\u6807\u7B7E_api_v1_media_personal_tags_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/creators': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u5A31\u521B\u4F5C\u8005\u5EFA\u8BAE_api_v1_media_creators_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6587\u5A31_api_v1_media_get']
    put?: never
    post: operations['\u521B\u5EFA\u6587\u5A31_api_v1_media_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/external/search': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u641C\u7D22\u5916\u90E8\u6587\u5A31_api_v1_media_external_search_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/external/{provider}/{external_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u5916\u90E8\u6587\u5A31\u8BE6\u60C5_api_v1_media_external__provider___external_id__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/sources': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u6587\u5A31\u6570\u636E\u6E90\u8BBE\u7F6E_api_v1_media_sources_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u6587\u5A31\u6570\u636E\u6E90\u914D\u7F6E_api_v1_media_sources_patch']
    trace?: never
  }
  '/media/sources/{provider}/test': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6D4B\u8BD5\u6587\u5A31\u6570\u636E\u6E90\u8FDE\u63A5_api_v1_media_sources__provider__test_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/import': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u4ECE\u5916\u90E8\u5019\u9009\u5BFC\u5165\u6587\u5A31_api_v1_media_import_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/import/bilibili/sync': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u540C\u6B65B\u7AD9\u8FFD\u756A_api_v1_media_import_bilibili_sync_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/import/commit': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u63D0\u4EA4\u5916\u90E8\u5BFC\u5165_api_v1_media_import_commit_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/public': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u516C\u5F00\u6587\u5A31_api_v1_media_public_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/public/{media_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u5F00\u6587\u5A31\u8BE6\u60C5_api_v1_media_public__media_id__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/{media_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u6587\u5A31\u8BE6\u60C5_api_v1_media__media_id__get']
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6587\u5A31_api_v1_media__media_id__delete']
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u6587\u5A31_api_v1_media__media_id__patch']
    trace?: never
  }
  '/media/{media_id}/assets/import-cover': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u4ECE\u5916\u90E8URL\u5BFC\u5165\u5C01\u9762_api_v1_media__media_id__assets_import_cover_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/{media_id}/assets/upload-cover': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u4E0A\u4F20\u672C\u5730\u5C01\u9762_api_v1_media__media_id__assets_upload_cover_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/media/{media_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u6587\u5A31_api_v1_media__media_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/stats/blog': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['blog_stats_api_v1_stats_blog_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/stats/dashboard': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['dashboard_stats_api_v1_stats_dashboard_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/stats/todos/completion-history': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['todo_completion_history_api_v1_stats_todos_completion_history_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/stats/pageview': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['post_pageview_api_v1_stats_pageview_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/stats/visitors': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['visitor_access_list_api_v1_stats_visitors_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/status': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['system_status_api_v1_system_status_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/public-settings': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u5F00\u8BBE\u7F6E_api_v1_system_public_settings_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/settings': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['get_settings_api_v1_system_settings_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['patch_settings_api_v1_system_settings_patch']
    trace?: never
  }
  '/system/ssg/status': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['get_ssg_status_api_v1_system_ssg_status_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/ssg/rebuild': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['rebuild_ssg_api_v1_system_ssg_rebuild_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/backups/r2': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u5907\u4EFD\u914D\u7F6E_api_v1_system_backups_r2_get']
    put: operations['\u4FDD\u5B58\u5907\u4EFD\u914D\u7F6E_api_v1_system_backups_r2_put']
    post?: never
    delete: operations['\u6E05\u9664\u5907\u4EFD\u914D\u7F6E_api_v1_system_backups_r2_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/backups': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5907\u4EFD\u5386\u53F2_api_v1_system_backups_get']
    put?: never
    post: operations['\u53D1\u8D77\u5907\u4EFD_api_v1_system_backups_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/backups/{job_id}/download': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u4E0B\u8F7D\u5907\u4EFD_api_v1_system_backups__job_id__download_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/system/backups/{job_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u5907\u4EFD\u8BB0\u5F55_api_v1_system_backups__job_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/widget/summary': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['widget_summary_api_v1_widget_summary_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/announcements/public': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u5F00\u516C\u544A_api_v1_announcements_public_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/announcements/public/latest': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u6700\u65B0\u516C\u544A_api_v1_announcements_public_latest_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/announcements': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u516C\u544A_api_v1_announcements_get']
    put?: never
    post: operations['\u521B\u5EFA\u516C\u544A_api_v1_announcements_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/announcements/{announcement_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u544A_api_v1_announcements__announcement_id__get']
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u516C\u544A_api_v1_announcements__announcement_id__delete']
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u516C\u544A_api_v1_announcements__announcement_id__patch']
    trace?: never
  }
  '/announcements/trash': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u6E05\u7A7A\u516C\u544A\u56DE\u6536\u7AD9_api_v1_announcements_trash_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/announcements/{announcement_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u516C\u544A_api_v1_announcements__announcement_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/friend-links': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u53CB\u94FE_api_v1_friend_links_get']
    put?: never
    post: operations['\u521B\u5EFA\u53CB\u94FE_api_v1_friend_links_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/friend-links/categories': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u53CB\u94FE\u5206\u7C7B_api_v1_friend_links_categories_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/friend-links/public': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u516C\u5F00\u53CB\u94FE_api_v1_friend_links_public_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/friend-links/{friend_link_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u53CB\u94FE_api_v1_friend_links__friend_link_id__get']
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u53CB\u94FE_api_v1_friend_links__friend_link_id__delete']
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u53CB\u94FE_api_v1_friend_links__friend_link_id__patch']
    trace?: never
  }
  '/friend-links/{friend_link_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u53CB\u94FE_api_v1_friend_links__friend_link_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/friend-links/exchange': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u4EA4\u6362\u53CB\u94FE_api_v1_friend_links_exchange_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/friend-links/{friend_link_id}/approve': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6279\u51C6\u53CB\u94FE_api_v1_friend_links__friend_link_id__approve_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/friend-links/{friend_link_id}/reject': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u62D2\u7EDD\u53CB\u94FE_api_v1_friend_links__friend_link_id__reject_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/site/public': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u5F00\u7AD9\u70B9\u5185\u5BB9_api_v1_site_public_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/site/content': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u7AD9\u70B9\u8FD0\u8425\u5185\u5BB9_api_v1_site_content_get']
    put: operations['\u4FDD\u5B58\u7AD9\u70B9\u8FD0\u8425\u5185\u5BB9_api_v1_site_content_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/feed': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['list_feed_api_v1_feed_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/rss.xml': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['rss_feed_api_v1_rss_xml_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/atom.xml': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['atom_feed_api_v1_atom_xml_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u52A8\u6001_api_v1_moments_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/public/{moment_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u5F00\u52A8\u6001_api_v1_moments_public__moment_id__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/{moment_id}/like': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u70B9\u8D5E\u52A8\u6001_api_v1_moments__moment_id__like_post']
    delete: operations['\u53D6\u6D88\u70B9\u8D5E\u52A8\u6001_api_v1_moments__moment_id__like_delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/{moment_id}/view': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u8BB0\u5F55\u52A8\u6001\u6D4F\u89C8_api_v1_moments__moment_id__view_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/draft': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8349\u7A3F_api_v1_moments_draft_get']
    put: operations['\u4FDD\u5B58\u8349\u7A3F_api_v1_moments_draft_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/publish': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u53D1\u5E03\u52A8\u6001_api_v1_moments_publish_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/{moment_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put: operations['\u66F4\u65B0\u52A8\u6001_api_v1_moments__moment_id__put']
    post?: never
    delete: operations['\u5220\u9664\u52A8\u6001_api_v1_moments__moment_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/{moment_id}/pinned': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u8BBE\u7F6E\u52A8\u6001\u7F6E\u9876_api_v1_moments__moment_id__pinned_patch']
    trace?: never
  }
  '/moments/{moment_id}/images': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images_get']
    put?: never
    post: operations['\u4E0A\u4F20\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/{moment_id}/images/order': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u91CD\u6392\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images_order_patch']
    trace?: never
  }
  '/moments/{moment_id}/images/{image_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images__image_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/my/list': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6211\u7684\u52A8\u6001_api_v1_moments_my_list_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/moments/{moment_id}/restore': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u6062\u590D\u52A8\u6001_api_v1_moments__moment_id__restore_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/music/public/config': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u5F00\u97F3\u4E50\u914D\u7F6E_api_v1_music_public_config_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/music/public/lyric/{track_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u516C\u5F00\u6B4C\u8BCD_api_v1_music_public_lyric__track_id__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/music/settings': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u8BFB\u53D6\u97F3\u4E50\u8BBE\u7F6E_api_v1_music_settings_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u97F3\u4E50\u8BBE\u7F6E_api_v1_music_settings_patch']
    trace?: never
  }
  '/music/preview': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u9884\u89C8\u5728\u7EBF\u6B4C\u5355_api_v1_music_preview_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/history': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u63A8\u9001\u8BB0\u5F55_api_v1_notifications_history_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/history/{record_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u63A8\u9001\u8BE6\u60C5_api_v1_notifications_history__record_id__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/history/{record_id}/resend': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u91CD\u53D1\u63A8\u9001_api_v1_notifications_history__record_id__resend_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/phone/stream': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u8BA2\u9605\u624B\u673A\u901A\u77E5_api_v1_notifications_phone_stream_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/phone/claim/{ticket}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u786E\u8BA4\u624B\u673A\u63A8\u9001_api_v1_notifications_phone_claim__ticket__post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/phone/devices': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u624B\u673A\u63A8\u9001\u8BBE\u7F6E_api_v1_notifications_phone_devices_get']
    put: operations['\u66F4\u65B0\u624B\u673A\u63A8\u9001\u8BBE\u7F6E_api_v1_notifications_phone_devices_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/friend-link-channels': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u53CB\u94FE\u63A8\u9001\u6E20\u9053_api_v1_notifications_friend_link_channels_get']
    put: operations['\u4FDD\u5B58\u53CB\u94FE\u63A8\u9001\u6E20\u9053_api_v1_notifications_friend_link_channels_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/channels': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels_get']
    put?: never
    post: operations['\u65B0\u5EFA\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/channels/{channel_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u79FB\u9664\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels__channel_id__delete']
    options?: never
    head?: never
    patch: operations['\u7F16\u8F91\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels__channel_id__patch']
    trace?: never
  }
  '/notifications/channels/{channel_id}/test': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u53D1\u9001\u63A8\u9001\u6D4B\u8BD5_api_v1_notifications_channels__channel_id__test_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/tokens': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens_get']
    put?: never
    post: operations['\u65B0\u5EFA\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/tokens/{token_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u79FB\u9664\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens__token_id__delete']
    options?: never
    head?: never
    patch: operations['\u7F16\u8F91\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens__token_id__patch']
    trace?: never
  }
  '/notifications/tokens/{token_id}/reset': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u91CD\u7F6E\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens__token_id__reset_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/notifications/send': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u53D1\u9001\u63A8\u9001\u6D88\u606F_api_v1_notifications_send_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/files': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/files/{file_path}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u8BFB\u53D6\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files__file_path__get']
    put: operations['\u4FDD\u5B58\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files__file_path__put']
    post?: never
    delete: operations['\u5220\u9664\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files__file_path__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/dependencies/python': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u5B89\u88C5Python\u4F9D\u8D56_api_v1_scheduled_tasks_dependencies_python_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/dependencies/node': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u5B89\u88C5Node\u4F9D\u8D56_api_v1_scheduled_tasks_dependencies_node_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/environment/global': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u5168\u5C40\u53D8\u91CF_api_v1_scheduled_tasks_environment_global_get']
    put: operations['\u4FDD\u5B58\u5168\u5C40\u53D8\u91CF_api_v1_scheduled_tasks_environment_global_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/runtimes': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8FD0\u884C\u65F6_api_v1_scheduled_tasks_runtimes_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u4EFB\u52A1_api_v1_scheduled_tasks_get']
    put?: never
    post: operations['\u521B\u5EFA\u4EFB\u52A1_api_v1_scheduled_tasks_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/{task_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put: operations['\u66F4\u65B0\u4EFB\u52A1_api_v1_scheduled_tasks__task_id__put']
    post?: never
    delete: operations['\u5220\u9664\u4EFB\u52A1_api_v1_scheduled_tasks__task_id__delete']
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/{task_id}/run': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u624B\u52A8\u6267\u884C_api_v1_scheduled_tasks__task_id__run_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/runs/history': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u8FD0\u884C\u5386\u53F2_api_v1_scheduled_tasks_runs_history_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/runs/{run_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u8FD0\u884C\u65E5\u5FD7_api_v1_scheduled_tasks_runs__run_id__get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/scheduled-tasks/runs/{run_id}/cancel': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post: operations['\u53D6\u6D88\u8FD0\u884C_api_v1_scheduled_tasks_runs__run_id__cancel_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/banner-images': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u5217\u51FA\u6A2A\u5E45\u56FE\u7247_api_v1_banner_images_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/sponsor': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u8D5E\u8D4F\u516C\u5F00\u6570\u636E_api_v1_sponsor_get']
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/sponsor/settings': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put: operations['\u66F4\u65B0\u8D5E\u8D4F\u8BBE\u7F6E_api_v1_sponsor_settings_put']
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/sponsor/records': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get: operations['\u83B7\u53D6\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records_get']
    put?: never
    post: operations['\u521B\u5EFA\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records_post']
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
  '/sponsor/records/{record_id}': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    get?: never
    put?: never
    post?: never
    delete: operations['\u5220\u9664\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records__record_id__delete']
    options?: never
    head?: never
    patch: operations['\u66F4\u65B0\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records__record_id__patch']
    trace?: never
  }
}
export type webhooks = Record<string, never>
export interface components {
  schemas: {
    AI__Part: {
      type?: 'text'
      text?: string | null
    }
    'AI______-Input': {
      base_url: string
      secret?: string | null
    }
    AnnouncementCreate: {
      title: string
      content?: string
      is_active?: boolean
    }
    AnnouncementListRead: {
      items: components['schemas']['AnnouncementRead'][]
      total: number
      page: number
      page_size: number
      pages: number
      active_total: number
      inactive_total: number
      trash_total: number
    }
    AnnouncementPublicRead: {
      id: string
      title: string
      content: string
      created_at: string
    }
    AnnouncementRead: {
      id: string
      title: string
      content: string
      is_active: boolean
      is_deleted?: boolean
      deleted_at?: string | null
      created_at: string
      updated_at: string
    }
    AnnouncementUpdate: {
      title?: string | null
      content?: string | null
      is_active?: boolean | null
    }
    'B_______-Input': {
      uid: string
      include_anime?: boolean
      include_drama?: boolean
    }
    'B_______-Output': {
      provider?: string
      total: number
      merged?: components['schemas']['app__modules__media__import_schemas___________'][]
      review_items?: components['schemas']['app__modules__media__import_schemas_________-Output'][]
      skipped_deleted_count?: number
    }
    BillAccountCreate: {
      name: string
      type: string
      initial_balance_cent?: number
      note?: string | null
    }
    BillAccountRead: {
      id: string
      name: string
      type: string
      initial_balance_cent: number
      current_balance_cent: number
      note?: string | null
      created_at: string
      updated_at: string
    }
    BillAccountSimpleRead: {
      id: string
      name: string
      type: string
    }
    BillAccountUpdate: {
      name?: string | null
      type?: string | null
      initial_balance_cent?: number | null
      note?: string | null
    }
    BillCategoryCreate: {
      type: string
      name: string
      color?: string
      icon?: string
      sort_order?: number
    }
    BillCategoryRead: {
      id: string
      type: string
      name: string
      color: string
      icon: string
      sort_order: number
      created_at: string
      updated_at: string
    }
    BillCategorySimpleRead: {
      id: string
      type: string
      name: string
      color: string
      icon: string
    }
    BillCategoryUpdate: {
      type?: string | null
      name?: string | null
      color?: string | null
      icon?: string | null
      sort_order?: number | null
    }
    BillMonthSummaryRead: {
      month: string
      income_cent: number
      expense_cent: number
      net_cent: number
      record_count: number
      daily_totals?: components['schemas']['BillSummaryDailyTotalRead'][]
      category_totals?: components['schemas']['BillSummaryCategoryRead'][]
    }
    BillRecordCreate: {
      type: string
      account_id: string
      target_account_id?: string | null
      category_id?: string | null
      amount_cent: number
      merchant?: string | null
      note?: string | null
      occurred_at: string
    }
    BillRecordRead: {
      id: string
      template_id?: string | null
      template_title?: string | null
      type: string
      amount_cent: number
      merchant?: string | null
      note?: string | null
      occurred_at: string
      account: components['schemas']['BillAccountSimpleRead']
      target_account?: components['schemas']['BillAccountSimpleRead'] | null
      category?: components['schemas']['BillCategorySimpleRead'] | null
      created_at: string
      updated_at: string
    }
    BillRecordUpdate: {
      type?: string | null
      account_id?: string | null
      target_account_id?: string | null
      category_id?: string | null
      amount_cent?: number | null
      merchant?: string | null
      note?: string | null
      occurred_at?: string | null
    }
    BillSummaryCategoryRead: {
      category_id: string
      type: string
      name: string
      color: string
      amount_cent: number
      record_count: number
    }
    BillSummaryDailyTotalRead: {
      date: string
      income_cent: number
      expense_cent: number
    }
    BillTemplateCreate: {
      title: string
      type: string
      account_id: string
      target_account_id?: string | null
      category_id?: string | null
      amount_cent: number
      merchant?: string | null
      note?: string | null
      day_of_month: number
      is_active?: boolean
    }
    BillTemplateGenerateResultRead: {
      month: string
      created_count: number
      skipped_count: number
    }
    BillTemplateRead: {
      id: string
      title: string
      type: string
      amount_cent: number
      merchant?: string | null
      note?: string | null
      day_of_month: number
      is_active: boolean
      account: components['schemas']['BillAccountSimpleRead']
      target_account?: components['schemas']['BillAccountSimpleRead'] | null
      category?: components['schemas']['BillCategorySimpleRead'] | null
      created_at: string
      updated_at: string
    }
    BillTemplateUpdate: {
      title?: string | null
      type?: string | null
      account_id?: string | null
      target_account_id?: string | null
      category_id?: string | null
      amount_cent?: number | null
      merchant?: string | null
      note?: string | null
      day_of_month?: number | null
      is_active?: boolean | null
    }
    Body________api_v1_articles__article_id__images_post: {
      file: string
    }
    Body________api_v1_media__media_id__assets_upload_cover_post: {
      file: string
    }
    Body________api_v1_moments__moment_id__images_post: {
      file: string
    }
    Body______api_v1_files_post: {
      file: string
      folder_id?: string | null
    }
    CredentialCreate: {
      space_id: string
      name: string
      read_only?: boolean
    }
    CredentialCreated: {
      credential: components['schemas']['CredentialRead']
      secret_access_key: string
    }
    CredentialRead: {
      id: string
      space_id: string
      name: string
      access_key_id: string
      read_only: boolean
      created_at: string
      last_used_at: string | null
    }
    FileArchiveRequest: {
      folder_ids?: string[]
      file_ids?: string[]
      archive_name?: string | null
    }
    FileBreadcrumbRead: {
      id: string | null
      name: string
    }
    FileExplorerRead: {
      current_folder: components['schemas']['FileFolderRead'] | null
      breadcrumbs: components['schemas']['FileBreadcrumbRead'][]
      tree: components['schemas']['FileFolderTreeNodeRead'][]
      folders: components['schemas']['FileFolderRead'][]
      files: components['schemas']['FileRead'][]
    }
    FileFolderCreate: {
      name: string
      parent_id?: string | null
    }
    FileFolderMove: {
      parent_id?: string | null
    }
    FileFolderRead: {
      id: string
      parent_id: string | null
      name: string
      system_key: string | null
      created_at: string
      updated_at: string
    }
    FileFolderRename: {
      name: string
    }
    FileFolderSearchRead: {
      id: string
      parent_id: string | null
      name: string
      system_key: string | null
      path: string
      updated_at: string
    }
    FileFolderTreeNodeRead: {
      id: string
      parent_id: string | null
      name: string
      system_key: string | null
      children: components['schemas']['FileFolderTreeNodeRead'][]
    }
    FileMove: {
      folder_id?: string | null
    }
    FilePageRead: {
      folders: components['schemas']['FileFolderRead'][]
      files: components['schemas']['FileRead'][]
      folder_count: number
      file_count: number
    }
    FileRead: {
      id: string
      folder_id: string | null
      purpose: 'file' | 'article_image' | 'moment_image' | 'media_asset'
      original_name: string
      url: string
      thumbnail_url: string | null
      size: number
      mime_type: string
      created_at: string
      updated_at: string | null
      article_id: string | null
      article_title: string | null
      moment_id: string | null
      moment_title: string | null
      media_item_id: string | null
      media_title: string | null
      media_asset_type: string | null
    }
    FileRename: {
      original_name: string
    }
    FileSearchItemRead: {
      id: string
      folder_id: string | null
      purpose: 'file' | 'article_image' | 'moment_image' | 'media_asset'
      original_name: string
      url: string
      thumbnail_url: string | null
      size: number
      mime_type: string
      created_at: string
      updated_at: string | null
      path: string
      article_id: string | null
      article_title: string | null
      moment_id: string | null
      moment_title: string | null
      media_item_id: string | null
      media_title: string | null
      media_asset_type: string | null
    }
    FileSearchRead: {
      folders: components['schemas']['FileFolderSearchRead'][]
      files: components['schemas']['FileSearchItemRead'][]
    }
    FileTrashItemRead: {
      id: string
      type: 'file' | 'folder'
      name: string
      original_parent_id: string | null
      path: string
      deleted_at: string
      purge_after: string
      remaining_days: number
      size: number | null
      mime_type: string | null
    }
    FileTrashRead: {
      items: components['schemas']['FileTrashItemRead'][]
    }
    GitCreate: {
      name: string
      root_folder_id: string
    }
    GitRestore: {
      commit: string
      file?: string | null
      head: string
    }
    GitRevision: {
      commit: string
      file?: string | null
    }
    GitTokenCreate: {
      label: string
      read_only?: boolean
    }
    HTTPValidationError: {
      detail?: components['schemas']['ValidationError'][]
    }
    HolidayCalendarYearRead: {
      year: number
      supported: boolean
      holiday_dates: string[]
      workday_dates: string[]
    }
    'MCP____-Input': 'mcp_readonly' | 'mcp_full'
    'MCP______-Input': {
      name?: string
      scope?: components['schemas']['MCP____-Input']
      mcp_modules?: string[] | null
      client_version?: string | null
      platform?: string | null
    }
    'MCP______-Output': {
      token: string
      expires_at: string
      credential: components['schemas']['app__modules__auth__credential_schemas__MCP____']
    }
    OIDC______: {
      provider_name: string
      authorize_path?: string
    }
    PaginatedResponse: {
      items: unknown[]
      total: number
      page: number
      page_size: number
      pages: number
    }
    ProtocolSettingsRead: {
      endpoint: string
      region: string
      path_style?: boolean
      spaces: components['schemas']['SpaceRead'][]
      supported: string[]
      pending: string[]
    }
    'R2__-Input': {
      account_id: string
      jurisdiction?: 'default' | 'eu' | 'fedramp'
      bucket: string
      prefix?: string
      access_key_id: string
      secret_access_key?: string
    }
    'R2__-Output': {
      account_id: string
      jurisdiction: 'default' | 'eu' | 'fedramp'
      bucket: string
      prefix: string
      access_key_id: string
      has_secret: boolean
    }
    RecurrenceType:
      | 'none'
      | 'daily'
      | 'weekly'
      | 'monthly'
      | 'yearly'
      | 'workday'
      | 'weekend'
      | 'holiday'
      | 'custom'
    ReminderRule: {
      trigger_type: 'start' | 'end' | 'custom'
      offset_minutes?: number
      remind_at?: string | null
    }
    ReminderSettings: {
      enabled: boolean
      default_offset_minutes: number
      date_only_time: string
      channel_ids: string[]
      send_mode: 'parallel' | 'sequential'
      grace_minutes: number
      max_retries: number
    }
    'SSG____-Input': {
      mode?: 'incremental' | 'full'
      slugs?: string[] | null
    }
    SpaceCreate: {
      name: string
      root_folder_id: string
    }
    SpaceRead: {
      id: string
      name: string
      root_folder_id: string
      root_folder_path: string
      available: boolean
      credentials: components['schemas']['CredentialRead'][]
    }
    TodoCreate: {
      start_date_only?: boolean
      end_date_only?: boolean
      reminders?: components['schemas']['ReminderRule'][] | null
      reminder_channel_ids?: string[] | null
      title: string
      description?: string | null
      importance?: number
      urgency?: number
      start_date?: string | null
      end_date?: string | null
      is_pinned?: boolean
      tags?: string[] | null
      recurrence_type?: components['schemas']['RecurrenceType']
      recurrence_interval?: number
      recurrence_count?: number
      times_per_interval?: number
    }
    TodoRead: {
      start_date_only: boolean
      end_date_only: boolean
      reminders: components['schemas']['ReminderRule'][] | null
      reminder_channel_ids: string[] | null
      id: string
      title: string
      description: string | null
      status: components['schemas']['TodoStatus']
      importance: number
      urgency: number
      start_date: string | null
      end_date: string | null
      is_pinned: boolean
      is_deleted: boolean
      deleted_at: string | null
      tags: string[] | null
      recurrence_type: components['schemas']['RecurrenceType']
      recurrence_interval: number
      recurrence_count: number
      times_per_interval: number
      interval_progress: number
      progress_reset_at: string | null
      created_at: string
      updated_at: string
    }
    TodoStatus: 'todo' | 'done'
    TodoTagRead: {
      name: string
      count: number
    }
    TodoUpdate: {
      start_date_only?: boolean
      end_date_only?: boolean
      reminders?: components['schemas']['ReminderRule'][] | null
      reminder_channel_ids?: string[] | null
      title?: string | null
      description?: string | null
      status?: components['schemas']['TodoStatus'] | null
      importance?: number | null
      urgency?: number | null
      start_date?: string | null
      end_date?: string | null
      is_pinned?: boolean | null
      is_deleted?: boolean | null
      tags?: string[] | null
      recurrence_type?: components['schemas']['RecurrenceType'] | null
      recurrence_interval?: number | null
      recurrence_count?: number | null
      times_per_interval?: number | null
      interval_progress?: number | null
    }
    ValidationError: {
      loc: (string | number)[]
      msg: string
      type: string
      input?: unknown
      ctx?: Record<string, never>
    }
    WebDAV____: {
      id: string
      username: string
      root_folder_id?: string | null
      root_folder_name?: string | null
      root_folder_path?: string | null
      root_folder_exposed?: boolean
      created_at: string
      last_used_at: string
      last_ip?: string | null
      expires_at: string
      revoked_at?: string | null
    }
    'WebDAV______-Output': {
      token: string
      expires_at: string
      credential: components['schemas']['WebDAV____']
    }
    WidgetPublicSummaryRead: {
      pending_count: number
      pinned_count: number
      overdue_count: number
      due_today_count: number
      items: components['schemas']['WidgetTodoSummaryItemRead'][]
    }
    WidgetSummaryRead: {
      username: string
      pending_count: number
      pinned_count: number
      overdue_count: number
      due_today_count: number
      items: components['schemas']['WidgetTodoSummaryItemRead'][]
    }
    WidgetTodoSummaryItemRead: {
      id: string
      title: string
      is_pinned: boolean
      importance: number
      urgency: number
      end_date?: string | null
    }
    '__AI______-Input': {
      title?: string | null
      content: string
      excerpt?: string | null
      category_names?: string[]
      tag_names?: string[]
      mode?: string
    }
    '__AI______-Output': {
      content: string
      summary?: string
    }
    '__AI_______-Input': {
      title?: string | null
      content: string
      excerpt?: string | null
      category_names?: string[]
      tag_names?: string[]
    }
    '__AI_______-Output': {
      title: string
      excerpt: string
      category_name?: string | null
      tag_names?: string[]
      reason?: string
    }
    __________: {
      id: string
      kind?: 'browser'
      device_name: string
      device_type?: 'browser'
      platform?: string | null
      last_ip?: string | null
      last_user_agent?: string | null
      expires_at: string
      last_used_at: string
      created_at: string
      is_current?: boolean
    }
    app__modules__ai_chat__schemas__AI______1: {
      id?: string | null
      role: 'system' | 'user' | 'assistant'
      content?: string
      parts?: components['schemas']['AI__Part'][] | null
    }
    app__modules__ai_chat__schemas__AI______2: {
      messages: components['schemas']['app__modules__ai_chat__schemas__AI______1'][]
    }
    app__modules__ai_chat__schemas__AI______3: {
      enabled?: boolean
      api_format?: 'responses' | 'chat_completions'
      base_url?: string
      model?: string
      max_output_tokens?: number | null
      timeout_seconds?: number
      system_prompt?: string
      reasoning_effort?: string
      tool_scope?: 'off' | 'readonly' | 'full'
      tool_modules?: string[] | null
      max_tool_rounds?: number
      secret?: string | null
    }
    app__modules__ai_chat__schemas__AI______4: {
      message: string
      config?: components['schemas']['app__modules__ai_chat__schemas__AI______3'] | null
      use_tools?: boolean
    }
    app__modules__ai_chat__schemas__AI______5: {
      enabled?: boolean
      api_format?: 'responses' | 'chat_completions'
      base_url?: string
      model?: string
      max_output_tokens?: number | null
      timeout_seconds?: number
      system_prompt?: string
      reasoning_effort?: string
      tool_scope?: 'off' | 'readonly' | 'full'
      tool_modules?: string[] | null
      max_tool_rounds?: number
      has_secret: boolean
      secret_updated_at?: string | null
      updated_at?: string | null
    }
    app__modules__ai_chat__schemas__AI______6: {
      id: string
      name: string
      context_window?: number | null
      max_output_tokens?: number | null
      reasoning_levels?: string[]
      native_endpoints?: string[]
    }
    app__modules__ai_chat__schemas__AI______7: {
      content: string
      duration_ms: number
      first_token_ms: number | null
      prompt_tokens: number | null
      completion_tokens: number | null
      total_tokens: number | null
      cached_tokens: number | null
      reasoning_tokens: number | null
      tool_calls: number
      finish_reason: string
    }
    app__modules__ai_chat__schemas__AI________2: {
      id: string
      name: string
      description: string
    }
    app__modules__ai_chat__schemas__AI________3: {
      id: string
      api_format: string
      model: string
      source: string
      status: string
      prompt_tokens: number | null
      completion_tokens: number | null
      total_tokens: number | null
      cached_tokens: number | null
      reasoning_tokens: number | null
      first_token_ms: number | null
      tool_calls: number
      finish_reason: string | null
      duration_ms: number
      message_count: number
      error_type: string | null
      error_message: string | null
      created_at: string
    }
    app__modules__ai_chat__schemas__AI________4: {
      items: components['schemas']['app__modules__ai_chat__schemas__AI________3'][]
      total: number
      page: number
      page_size: number
      pages: number
    }
    app__modules__articles__schemas_______: {
      title: string
      content: string
      excerpt?: string | null
      cover_url?: string | null
      organization_state?: 'inbox' | 'organized' | 'archived'
      category?: components['schemas']['app__modules__articles__schemas________1'] | null
      tags?: components['schemas']['app__modules__articles__schemas________2'][]
      series?: string | null
      series_order?: number | null
      author_name?: string | null
      source_url?: string | null
      created_at?: string | null
      last_edited_at?: string | null
      updated_at?: string | null
      archived_at?: string | null
      article_created_at?: string | null
    } & {
      [key: string]: unknown
    }
    app__modules__articles__schemas________1: {
      name: string
    }
    app__modules__articles__schemas________2: {
      name: string
    }
    app__modules__articles__schemas________3: {
      title: string
      content?: string
      excerpt?: string | null
      cover_url?: string | null
      category_id?: string | null
      tag_ids?: string[]
      pinned?: boolean
      series?: string | null
      series_order?: number | null
      author_name?: string | null
      source_url?: string | null
      article_created_at?: string | null
    }
    app__modules__articles__schemas________4: {
      title?: string | null
      content?: string | null
      excerpt?: string | null
      cover_url?: string | null
      category_id?: string | null
      tag_ids?: string[] | null
      organization_state?: ('inbox' | 'organized' | 'archived') | null
      pinned?: boolean | null
      series?: string | null
      series_order?: number | null
      author_name?: string | null
      source_url?: string | null
      article_created_at?: string | null
    }
    app__modules__articles__schemas________5: {
      name: string
      description?: string | null
    }
    app__modules__articles__schemas________6: {
      name: string
    }
    app__modules__articles__schemas________7: {
      id: string
      name: string
      slug: string
      created_at: string
    }
    app__modules__articles__schemas________8: {
      id: string
      name: string
      slug: string
      description?: string | null
      article_count?: number
      created_at: string
    }
    app__modules__articles__schemas________9: {
      id: string
      title: string
      slug: string
      content: string
      import_metadata?: {
        [key: string]: unknown
      } | null
      organization_state?: string
      archived_at?: string | null
      converted_items?: components['schemas']['app__modules__articles__schemas__________6'][]
      excerpt?: string | null
      cover_url?: string | null
      status: string
      view_count: number
      like_count: number
      liked?: boolean
      word_count: number
      author: components['schemas']['app__modules__users__schemas________-Output']
      category?: components['schemas']['app__modules__articles__schemas________8'] | null
      tags?: components['schemas']['app__modules__articles__schemas________7'][]
      is_deleted?: boolean
      deleted_at?: string | null
      published_at?: string | null
      created_at: string
      article_created_at?: string | null
      last_edited_at: string
      updated_at: string
      revision?: number
      has_unpublished_changes?: boolean
      pinned?: boolean
      series?: string | null
      series_order?: number | null
      author_name?: string | null
      source_url?: string | null
    }
    'app__modules__articles__schemas_________-Output': {
      id: string
      title: string
      slug: string
      excerpt?: string | null
      cover_url?: string | null
      published_at?: string | null
      article_created_at?: string | null
      view_count?: number
      like_count?: number
      author: components['schemas']['app__modules__users__schemas________-Output']
      tags?: components['schemas']['app__modules__articles__schemas________7'][]
      category?: components['schemas']['app__modules__articles__schemas________8'] | null
      pinned?: boolean
      series?: string | null
      series_order?: number | null
      author_name?: string | null
      source_url?: string | null
    }
    app__modules__articles__schemas__________1: {
      version?: 2
      articles: components['schemas']['app__modules__articles__schemas_______'][]
    }
    app__modules__articles__schemas__________10: {
      prev?: components['schemas']['app__modules__articles__schemas__________9'] | null
      next?: components['schemas']['app__modules__articles__schemas__________9'] | null
      related: components['schemas']['app__modules__articles__schemas_________-Output'][]
      random: components['schemas']['app__modules__articles__schemas_________-Output'][]
    }
    app__modules__articles__schemas__________11: {
      used_by_publication?: boolean
      id: string
      original_name: string
      url: string
      preview_url: string
      thumbnail_url?: string | null
      size: number
      mime_type: string
      created_at: string
    }
    app__modules__articles__schemas__________2: {
      visibility?: 'public' | 'login_required'
      expected_revision: number
    }
    app__modules__articles__schemas__________3: {
      title?: string | null
      content?: string | null
      excerpt?: string | null
      cover_url?: string | null
      category_id?: string | null
      tag_ids?: string[] | null
      organization_state?: 'inbox' | 'organized' | 'archived'
      pinned?: boolean
      series?: string | null
      series_order?: number | null
      author_name?: string | null
      source_url?: string | null
      article_created_at?: string | null
    }
    app__modules__articles__schemas__________4: {
      pinned: boolean
    }
    app__modules__articles__schemas__________5: {
      imported: number
    }
    app__modules__articles__schemas__________6: {
      id: string
      target_type: string
      target_id: string
      created_at: string
    }
    app__modules__articles__schemas__________7: {
      view_count: number
      changed: boolean
    }
    app__modules__articles__schemas__________8: {
      like_count: number
      changed: boolean
      liked: boolean
    }
    app__modules__articles__schemas__________9: {
      title: string
      slug: string
    }
    app__modules__articles__schemas___________1: {
      title: string
      description?: string | null
      start_date?: string | null
      end_date?: string | null
    }
    app__modules__articles__schemas___________2: {
      title: string
      content_text?: string | null
      note?: string | null
      type?: 'text' | 'link'
    }
    app__modules__articles__schemas___________3: {
      visibility: 'public' | 'login_required'
    }
    app__modules__auth__credential_models__MCP____: 'mcp_readonly' | 'mcp_full'
    app__modules__auth__credential_schemas__MCP____: {
      id: string
      name: string
      scope: components['schemas']['app__modules__auth__credential_models__MCP____']
      mcp_modules?: string[] | null
      client_version?: string | null
      platform?: string | null
      last_ip?: string | null
      last_user_agent?: string | null
      expires_at: string
      last_used_at: string
      created_at: string
      revoked_at?: string | null
    }
    app__modules__auth__credentials_api________: {
      id: string
      protocol: 'webdav' | 'mcp' | 's3' | 'git'
      name: string
      read_only: boolean
      target: string
      resource_name?: string | null
      repo_id?: string | null
      created_at: string
      last_used_at: string | null
      last_ip: string | null
      last_user_agent: string | null
      expires_at?: string | null
      revoked_at: string | null
    }
    app__modules__auth__device_models__________1: 'desktop' | 'phone' | 'other'
    app__modules__auth__device_models__________2: 'full_client'
    'app__modules__auth__device_schemas________-Input': {
      username: string
      password: string
      captcha_token?: string | null
      captcha_randstr?: string | null
      device_name: string
      client_device_id: string
      device_type: components['schemas']['app__modules__auth__device_models__________1']
      scope: components['schemas']['app__modules__auth__device_models__________2']
      client_version?: string | null
      platform?: string | null
    }
    app__modules__auth__device_schemas__________2: {
      id: string
      device_name: string
      device_type: string
      scope: string
      client_version?: string | null
      platform?: string | null
      last_ip?: string | null
      last_user_agent?: string | null
      expires_at: string
      last_used_at: string
      created_at: string
      revoked_at?: string | null
    }
    app__modules__auth__device_schemas__________3: {
      token: string
      expires_at: string
      session: components['schemas']['app__modules__auth__device_schemas__________2']
      user: components['schemas']['app__modules__users__schemas______-Output']
    }
    'app__modules__auth__device_schemas___________-Input': {
      device_name?: string
      client_version?: string | null
      platform?: string | null
    }
    app__modules__auth__device_schemas_____________2: {
      token: string
      expires_at: string
      session: components['schemas']['app__modules__auth__device_schemas__________2']
    }
    app__modules__auth__device_schemas_____________3: {
      id: string
      device_name: string
      device_type: string
      scope: string
      client_version?: string | null
      platform?: string | null
      last_ip?: string | null
      last_user_agent?: string | null
      expires_at: string
      last_used_at: string
      created_at: string
      revoked_at?: string | null
      kind?: 'device'
      is_current?: boolean
    }
    app__modules__auth__qr_schemas____________1: {
      qr_id: string
      poll_secret: string
    }
    app__modules__auth__qr_schemas____________2: {
      token: string
    }
    app__modules__auth__qr_schemas____________3: {
      qr_id: string
      poll_secret: string
      qr_content: string
    }
    app__modules__auth__qr_schemas____________4: {
      status: 'pending' | 'confirmed'
    }
    app__modules__auth__qr_schemas____________5: {
      status: 'pending' | 'confirmed'
      created_at?: string | null
      scanned_at?: string | null
      requester_device?: string | null
      requester_platform?: string | null
      requester_ip?: string | null
    }
    app__modules__auth__qr_schemas____________6: {
      status: 'confirmed'
    }
    app__modules__auth__schemas______: {
      username: string
      password: string
      captcha_token?: string | null
      captcha_randstr?: string | null
    }
    app__modules__auth__schemas________: {
      captcha?: components['schemas']['app__modules__auth__schemas____________1'] | null
      oidc?: components['schemas']['OIDC______'] | null
      qr_login: components['schemas']['app__modules__auth__schemas____________2']
    }
    app__modules__auth__schemas____________1: {
      provider: 'turnstile' | 'tencent' | 'aliyun'
      site_key?: string | null
      app_id?: string | null
      scene_id?: string | null
      prefix?: string | null
    }
    app__modules__auth__schemas____________2: {
      scheme_prefix?: string
    }
    'app__modules__auth__settings_schemas________-Input': {
      captcha_provider?: '' | 'turnstile' | 'tencent' | 'aliyun'
      turnstile_site_key?: string
      turnstile_secret_key?: string | null
      tencent_captcha_app_id?: string
      tencent_captcha_app_secret_key?: string | null
      tencent_captcha_region?: string
      aliyun_captcha_access_key_id?: string
      aliyun_captcha_access_key_secret?: string | null
      aliyun_captcha_scene_id?: string
      aliyun_captcha_prefix?: string
      aliyun_captcha_endpoint?: string
      oidc_enabled?: boolean
      oidc_issuer?: string
      oidc_client_id?: string
      oidc_client_secret?: string | null
      oidc_scopes?: string
      oidc_provider_name?: string
      oidc_allowed_emails?: string
      oidc_allowed_subjects?: string
      oidc_redirect_uri?: string
      oidc_redirect_path?: string
    }
    'app__modules__auth__settings_schemas________-Output': {
      captcha_provider?: string
      turnstile_site_key?: string
      has_turnstile_secret?: boolean
      tencent_captcha_app_id?: string
      has_tencent_captcha_app_secret?: boolean
      tencent_captcha_region?: string
      aliyun_captcha_access_key_id?: string
      has_aliyun_captcha_access_key_secret?: boolean
      aliyun_captcha_scene_id?: string
      aliyun_captcha_prefix?: string
      aliyun_captcha_endpoint?: string
      oidc_enabled?: boolean
      oidc_issuer?: string
      oidc_client_id?: string
      has_oidc_client_secret?: boolean
      oidc_scopes?: string
      oidc_provider_name?: string
      oidc_allowed_emails?: string
      oidc_allowed_subjects?: string
      oidc_redirect_uri?: string
      oidc_redirect_path?: string
      captcha_ready?: boolean
      oidc_ready?: boolean
      updated_at?: string | null
    }
    app__modules__auth__webdav_api__WebDAV________1: {
      username: string
      root_folder_id: string
      root_folder_exposed?: boolean
    }
    app__modules__auth__webdav_api__WebDAV________2: {
      root_folder_id: string
      root_folder_exposed?: boolean
    }
    'app__modules__comments__schemas______-Input': {
      path: string
      title?: string | null
      nickname?: string | null
      email?: string | null
      content: string
      parent_id?: string | null
    }
    'app__modules__comments__schemas______-Output': {
      id: string
      parent_id?: string | null
      reply_to_id?: string | null
      reply_to_nickname?: string | null
      nickname: string
      avatar?: string | null
      content: string
      is_admin: boolean
      status: string
      like_count: number
      liked?: boolean
      created_at: string
      replies?: components['schemas']['app__modules__comments__schemas______-Output'][]
    }
    'app__modules__comments__schemas__________-Input': {
      ids: string[]
      action: 'approve' | 'reject' | 'delete'
    }
    app__modules__comments__schemas__________1: {
      status: 'pending' | 'approved' | 'rejected'
    }
    app__modules__comments__schemas__________2: {
      content: string
    }
    app__modules__comments__schemas__________3: {
      id: string
      parent_id?: string | null
      reply_to_id?: string | null
      reply_to_nickname?: string | null
      nickname: string
      avatar?: string | null
      content: string
      is_admin: boolean
      status: string
      like_count: number
      liked?: boolean
      created_at: string
      replies?: components['schemas']['app__modules__comments__schemas______-Output'][]
      target_path: string
      target_title?: string | null
      email?: string | null
      ip_address?: string | null
      user_agent?: string | null
      is_deleted?: boolean
      deleted_at?: string | null
      updated_at: string
    }
    app__modules__comments__schemas__________4: {
      path: string
      title?: string | null
      count: number
    }
    app__modules__comments__schemas__________5: {
      total?: number
      pending?: number
      approved?: number
      rejected?: number
      trash?: number
      paths?: components['schemas']['app__modules__comments__schemas__________4'][]
    }
    app__modules__comments__schemas__________6: {
      id: string
      status: string
      message: string
    }
    app__modules__comments__schemas__________7: {
      like_count: number
      liked: boolean
      changed: boolean
    }
    app__modules__comments__schemas____________2: {
      items: components['schemas']['app__modules__comments__schemas__________3'][]
      total: number
      page: number
      page_size: number
      pages: number
      counts: components['schemas']['app__modules__comments__schemas__________5']
    }
    app__modules__comments__schemas____________3: {
      updated: number
    }
    'app__modules__friend_links__schemas______-Output': {
      id: string
      name: string
      url: string
      description?: string | null
      logo_url?: string | null
      category?: string | null
      status: string
      is_auto_exchange: boolean
      is_deleted?: boolean
      deleted_at?: string | null
      contact_email?: string | null
      contact_name?: string | null
      created_at: string
      updated_at: string
    }
    'app__modules__friend_links__schemas________-Input': {
      name: string
      url: string
      description?: string | null
      logo_url?: string | null
      category?: string | null
      contact_email?: string | null
      contact_name?: string | null
      backlink_url: string
    }
    app__modules__friend_links__schemas________1: {
      name: string
      url: string
      description?: string | null
      logo_url?: string | null
      category?: string | null
      contact_email?: string | null
      contact_name?: string | null
      status?: 'pending' | 'approved' | 'rejected'
    }
    app__modules__friend_links__schemas________2: {
      name?: string | null
      url?: string | null
      description?: string | null
      logo_url?: string | null
      category?: string | null
      status?: string | null
      contact_email?: string | null
      contact_name?: string | null
    }
    app__modules__friend_links__schemas__________2: {
      category: string
      count: number
    }
    app__modules__friend_links__schemas__________3: {
      total?: number
      pending?: number
      approved?: number
      rejected?: number
      active_total?: number
      recycle_bin?: number
      categories?: components['schemas']['app__modules__friend_links__schemas__________2'][]
    }
    app__modules__friend_links__schemas__________4: {
      items: components['schemas']['app__modules__friend_links__schemas______-Output'][]
      total: number
      page: number
      page_size: number
      pages: number
      counts: components['schemas']['app__modules__friend_links__schemas__________3']
    }
    app__modules__friend_links__schemas__________5: {
      id: string
      name: string
      url: string
      description?: string | null
      logo_url?: string | null
      category?: string | null
    }
    app__modules__materials__models________1: 'link' | 'text' | 'image' | 'file'
    app__modules__materials__models________2: 'pending' | 'active' | 'archived'
    'app__modules__materials__schemas______-Output': {
      id: string
      type: components['schemas']['app__modules__materials__models________1']
      title: string | null
      content_text: string | null
      note: string | null
      status: components['schemas']['app__modules__materials__models________2']
      tags: string[] | null
      assets: components['schemas']['app__modules__materials__schemas__________3'][]
      archived_at: string | null
      is_deleted: boolean
      deleted_at: string | null
      created_at: string
      updated_at: string
    }
    'app__modules__materials__schemas________-Input': {
      file_id: string
      sort_order?: number
    }
    app__modules__materials__schemas________1: {
      type?: components['schemas']['app__modules__materials__models________1']
      title?: string | null
      content_text?: string | null
      note?: string | null
      status?: components['schemas']['app__modules__materials__models________2']
      tags?: string[] | null
      assets?: components['schemas']['app__modules__materials__schemas________-Input'][] | null
    }
    app__modules__materials__schemas________2: {
      type?: components['schemas']['app__modules__materials__models________1'] | null
      title?: string | null
      content_text?: string | null
      note?: string | null
      status?: components['schemas']['app__modules__materials__models________2'] | null
      tags?: string[] | null
      assets?: components['schemas']['app__modules__materials__schemas________-Input'][] | null
    }
    app__modules__materials__schemas__________: {
      ids: string[]
      status: components['schemas']['app__modules__materials__models________2']
    }
    app__modules__materials__schemas__________2: {
      name: string
      count: number
    }
    app__modules__materials__schemas__________3: {
      id: string
      file_id: string
      sort_order: number
      created_at: string
      file: components['schemas']['FileRead']
    }
    'app__modules__media__import_schemas_________-Input': {
      provider: string
      external_id: string
      title: string
      original_title?: string | null
      media_type: 'game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other'
      suggested_status?: 'planned' | 'doing' | 'done' | 'paused' | 'dropped'
      creator?: string | null
      summary?: string | null
      genres?: string[]
      tags?: string[]
      release_date?: string | null
      cover_url?: string | null
      external_url?: string | null
      target_media_id?: string | null
    }
    'app__modules__media__import_schemas_________-Output': {
      provider: string
      external_id: string
      title: string
      original_title?: string | null
      media_type: 'game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other'
      suggested_status?: 'planned' | 'doing' | 'done' | 'paused' | 'dropped'
      creator?: string | null
      summary?: string | null
      genres?: string[]
      tags?: string[]
      release_date?: string | null
      cover_url?: string | null
      external_url?: string | null
      existing_matches?: components['schemas']['app__modules__media__import_schemas____________2'][]
    }
    'app__modules__media__import_schemas__________-Input': {
      items: components['schemas']['app__modules__media__import_schemas_________-Input'][]
    }
    app__modules__media__import_schemas___________: {
      media_id: string
      title: string
      updated_fields?: string[]
    }
    app__modules__media__import_schemas____________2: {
      media_id: string
      title: string
      media_type: 'game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other'
      status: 'planned' | 'doing' | 'done' | 'paused' | 'dropped'
    }
    app__modules__media__import_schemas____________3: {
      created_count?: number
      merged_count?: number
      skipped_deleted_count?: number
      merged?: components['schemas']['app__modules__media__import_schemas___________'][]
    }
    app__modules__media__schemas_______: {
      name: string
      count: number
    }
    app__modules__media__schemas_________: {
      name: string
      count: number
    }
    app__modules__media__schemas__________1: {
      title: string
      original_title?: string | null
      media_type: 'game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other'
      status: 'planned' | 'doing' | 'done' | 'paused' | 'dropped'
      rating?: number | null
      creator?: string | null
      summary?: string | null
      description?: string | null
      genres?: string[] | null
      tags?: string[] | null
      personal_tags?: string[] | null
      release_date?: string | null
      primary_cover_asset_id?: string | null
      is_visible?: boolean
    }
    app__modules__media__schemas__________2: {
      title?: string | null
      original_title?: string | null
      media_type?:
        ('game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other') | null
      status?: ('planned' | 'doing' | 'done' | 'paused' | 'dropped') | null
      rating?: number | null
      creator?: string | null
      summary?: string | null
      description?: string | null
      genres?: string[] | null
      tags?: string[] | null
      personal_tags?: string[] | null
      release_date?: string | null
      primary_cover_asset_id?: string | null
      is_visible?: boolean | null
    }
    app__modules__media__schemas__________3: {
      id: string
      media_item_id: string
      asset_type: 'cover' | 'backdrop' | 'screenshot' | 'logo' | 'other'
      storage_key?: string | null
      external_url?: string | null
      thumbnail_url?: string | null
      source_provider?: string | null
      source_asset_id?: string | null
      original_name?: string | null
      mime_type?: string | null
      width?: number | null
      height?: number | null
      size?: number | null
      attribution?: string | null
      license?: string | null
      is_primary: boolean
      sort_order: number
      url?: string | null
      preview_url?: string | null
      created_at: string
      updated_at: string
    }
    app__modules__media__schemas__________4: {
      id: string
      title: string
      original_title?: string | null
      media_type: 'game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other'
      status: 'planned' | 'doing' | 'done' | 'paused' | 'dropped'
      rating?: number | null
      creator?: string | null
      summary?: string | null
      description?: string | null
      genres?: string[]
      tags?: string[]
      personal_tags?: string[]
      release_date?: string | null
      primary_cover_asset_id?: string | null
      primary_cover_asset?: components['schemas']['app__modules__media__schemas__________3'] | null
      assets?: components['schemas']['app__modules__media__schemas__________3'][]
      external_sources?: components['schemas']['app__modules__media__schemas____________3'][]
      is_visible: boolean
      is_deleted?: boolean
      deleted_at?: string | null
      created_at: string
      updated_at: string
    }
    app__modules__media__schemas__________5: {
      items: components['schemas']['app__modules__media__schemas__________4'][]
      total: number
      page: number
      page_size: number
      pages: number
      all_data_updated_at?: string | null
      media_type_counts?: components['schemas']['app__modules__media__schemas_______'][]
      status_counts?: components['schemas']['app__modules__media__schemas_______'][]
    }
    app__modules__media__schemas__________6: {
      provider: string
      external_id: string
      title: string
      original_title?: string | null
      media_type: 'game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other'
      creators?: string[]
      summary?: string | null
      description?: string | null
      genres?: string[]
      tags?: string[]
      release_date?: string | null
      cover_url?: string | null
      thumbnail_url?: string | null
      external_url?: string | null
      raw?: {
        [key: string]: unknown
      } | null
    }
    app__modules__media__schemas____________1: {
      provider: string
      external_id: string
      status?: 'planned' | 'doing' | 'done' | 'paused' | 'dropped'
      rating?: number | null
      is_visible?: boolean
      localize_cover?: boolean
    }
    app__modules__media__schemas____________2: {
      external_url: string
      source_provider?: string | null
      source_asset_id?: string | null
      original_name?: string | null
      attribution?: string | null
      license?: string | null
      set_primary?: boolean
    }
    app__modules__media__schemas____________3: {
      id: string
      media_item_id: string
      provider: string
      external_id: string
      external_url?: string | null
      fetched_at: string
      created_at: string
      updated_at: string
    }
    app__modules__media__schemas____________4: {
      items: components['schemas']['app__modules__media__schemas__________6'][]
    }
    app__modules__media__source_schemas_____________1: {
      tmdb_enabled?: boolean | null
      tmdb_token?: string | null
      rawg_enabled?: boolean | null
      rawg_api_key?: string | null
      igdb_enabled?: boolean | null
      igdb_client_id?: string | null
      igdb_access_token?: string | null
      proxy_url?: string | null
      request_timeout_seconds?: number | null
      image_max_bytes?: number | null
      cache_ttl_seconds?: number | null
    }
    app__modules__media__source_schemas_____________2: {
      tmdb_token?: string | null
      rawg_api_key?: string | null
      igdb_client_id?: string | null
      igdb_access_token?: string | null
      proxy_url?: string | null
      request_timeout_seconds?: number | null
    }
    app__modules__media__source_schemas_____________3: {
      tmdb_enabled?: boolean
      tmdb_configured?: boolean
      tmdb_token_updated_at?: string | null
      rawg_enabled?: boolean
      rawg_configured?: boolean
      rawg_api_key_updated_at?: string | null
      igdb_enabled?: boolean
      igdb_client_id?: string
      igdb_configured?: boolean
      igdb_access_token_updated_at?: string | null
      proxy_url?: string
      request_timeout_seconds?: number
      image_max_bytes?: number
      cache_ttl_seconds?: number
      updated_at?: string | null
    }
    app__modules__media__source_schemas_____________4: {
      provider: string
      ok: boolean
      message: string
      latency_ms: number
    }
    'app__modules__moments__schemas______-Output': {
      id: string
      content: string
      location?: string | null
      visibility?: 'login_required' | 'public'
      pinned?: boolean
      is_published: boolean
      view_count: number
      like_count: number
      liked?: boolean
      images?: components['schemas']['app__modules__moments__schemas__________3'][]
      is_deleted?: boolean
      deleted_at?: string | null
      published_at?: string | null
      created_at: string
      last_edited_at: string
      updated_at: string
    }
    app__modules__moments__schemas________1: {
      content: string
      location?: string | null
      pinned?: boolean
      visibility?: 'login_required' | 'public'
    }
    app__modules__moments__schemas________2: {
      content: string
      location?: string | null
      pinned?: boolean
      visibility?: 'login_required' | 'public'
    }
    app__modules__moments__schemas__________: {
      image_ids?: string[]
    }
    app__modules__moments__schemas__________1: {
      content: string
      location?: string | null
      pinned?: boolean
      visibility?: 'login_required' | 'public'
    }
    app__modules__moments__schemas__________2: {
      pinned: boolean
    }
    app__modules__moments__schemas__________3: {
      id: string
      original_name: string
      url: string
      preview_url: string
      thumbnail_url?: string | null
      size: number
      mime_type: string
      sort_order: number
      created_at: string
    }
    app__modules__moments__schemas__________4: {
      id: string
      content: string
      location?: string | null
      visibility?: 'login_required' | 'public'
      pinned?: boolean
      view_count: number
      like_count: number
      liked?: boolean
      images?: components['schemas']['app__modules__moments__schemas__________3'][]
      published_at: string
      last_edited_at: string
      user: components['schemas']['app__modules__users__schemas________-Output']
    }
    app__modules__moments__schemas__________5: {
      like_count: number
      changed: boolean
      liked: boolean
    }
    app__modules__moments__schemas__________6: {
      view_count: number
      changed: boolean
    }
    app__modules__moments__schemas__________7: {
      id: string
      content: string
      location?: string | null
      visibility?: 'login_required' | 'public'
      pinned?: boolean
      images?: components['schemas']['app__modules__moments__schemas__________3'][]
      is_deleted?: boolean
      deleted_at?: string | null
      last_edited_at: string
      updated_at: string
    }
    app__modules__music__schemas__________1: {
      name: string
      artist?: string
      url: string
      cover?: string
      lrc?: string
    }
    app__modules__music__schemas__________2: {
      mode?: ('meting' | 'local') | null
      volume?: number | null
      play_mode?: ('list' | 'one' | 'random') | null
      show_lyrics?: boolean | null
      meting?: components['schemas']['app__modules__music__schemas____________1'] | null
      local_playlist?: components['schemas']['app__modules__music__schemas__________1'][] | null
    }
    app__modules__music__schemas__________3: {
      id: string
      name: string
      artist: string
      url: string
      cover?: string
      lrc?: string
    }
    app__modules__music__schemas__________4: {
      mode: 'meting' | 'local'
      volume: number
      play_mode: 'list' | 'one' | 'random'
      show_lyrics: boolean
      meting: components['schemas']['app__modules__music__schemas____________4']
      local_playlist?: components['schemas']['app__modules__music__schemas__________1'][]
      updated_at?: string | null
    }
    app__modules__music__schemas____________1: {
      api?: string | null
      server?: ('netease' | 'tencent' | 'kugou' | 'xiami' | 'baidu') | null
      type?: ('song' | 'playlist' | 'album' | 'search' | 'artist') | null
      id?: string | null
      auth?: string | null
      fallback_apis?: string[] | null
      cache_ttl_seconds?: number | null
    }
    app__modules__music__schemas____________2: {
      api?: string | null
      server?: ('netease' | 'tencent' | 'kugou' | 'xiami' | 'baidu') | null
      type?: ('song' | 'playlist' | 'album' | 'search' | 'artist') | null
      id?: string | null
      auth?: string | null
      fallback_apis?: string[] | null
    }
    app__modules__music__schemas____________3: {
      mode: 'meting' | 'local'
      volume: number
      play_mode: 'list' | 'one' | 'random'
      show_lyrics: boolean
      playlist?: components['schemas']['app__modules__music__schemas__________3'][]
      error?: string | null
    }
    app__modules__music__schemas____________4: {
      api: string
      server: 'netease' | 'tencent' | 'kugou' | 'xiami' | 'baidu'
      type: 'song' | 'playlist' | 'album' | 'search' | 'artist'
      id: string
      auth_configured?: boolean
      fallback_apis?: string[]
      cache_ttl_seconds?: number
    }
    app__modules__music__schemas____________5: {
      ok: boolean
      message: string
      count?: number
      tracks?: components['schemas']['app__modules__music__schemas__________3'][]
    }
    app__modules__notifications__api__________: {
      send_mode?: 'parallel' | 'sequential'
      channel_ids?: string[]
      default_channel_ids?: string[]
    }
    'app__modules__notifications__schemas______-Input': {
      icon?: ('bell' | 'todo' | 'alert' | 'chat' | 'server' | 'mail') | null
      channel_ids?: string[] | null
      content_type?: ('text' | 'markdown' | 'html') | null
      title: string
      content: string
    }
    'app__modules__notifications__schemas______-Output': {
      id: string
      name: string
    }
    app__modules__notifications__schemas_______: {
      channel_id: string
      name: string
      success: boolean
      error?: string | null
    }
    app__modules__notifications__schemas__________: {
      id: string
      name: string
      channel_ids: string[]
      default_channel_ids: string[]
      send_mode: 'parallel' | 'sequential'
      default_content_type: 'text' | 'markdown' | 'html'
      enabled: boolean
      last_used_at: string | null
      created_at: string
      token: string
    }
    app__modules__notifications__schemas__________1: {
      session_id: string
      enabled: boolean
      note?: string
    }
    app__modules__notifications__schemas__________10: {
      results: components['schemas']['app__modules__notifications__schemas_______'][]
    }
    app__modules__notifications__schemas__________11: {
      session_id: string
      enabled: boolean
      note?: string
      device_name: string
      online: boolean
      created_at: string
    }
    app__modules__notifications__schemas__________12: {
      icon: 'bell' | 'todo' | 'alert' | 'chat' | 'server' | 'mail'
      send_mode: 'parallel' | 'sequential'
      default_enabled: boolean
      devices: components['schemas']['app__modules__notifications__schemas__________11'][]
    }
    app__modules__notifications__schemas__________13: {
      id: string
      name: string
      provider:
        | (
            | 'bark'
            | 'serverchan'
            | 'pushplus'
            | 'wxpusher'
            | 'ntfy'
            | 'wecom'
            | 'feishu'
            | 'dingtalk'
            | 'webhook'
            | 'resend'
          )
        | 'phone'
      enabled: boolean
      has_config?: boolean
      created_at: string
      updated_at: string
    }
    app__modules__notifications__schemas__________14: {
      id: string
      name: string
      channel_ids: string[]
      default_channel_ids: string[]
      send_mode: 'parallel' | 'sequential'
      default_content_type: 'text' | 'markdown' | 'html'
      enabled: boolean
      last_used_at: string | null
      created_at: string
    }
    app__modules__notifications__schemas__________2: {
      icon: 'bell' | 'todo' | 'alert' | 'chat' | 'server' | 'mail'
      send_mode: 'parallel' | 'sequential'
      default_enabled: boolean
      devices: components['schemas']['app__modules__notifications__schemas__________1'][]
    }
    app__modules__notifications__schemas__________3: {
      name: string
      provider:
        | 'bark'
        | 'serverchan'
        | 'pushplus'
        | 'wxpusher'
        | 'ntfy'
        | 'wecom'
        | 'feishu'
        | 'dingtalk'
        | 'webhook'
        | 'resend'
      config: {
        [key: string]: string
      }
      enabled?: boolean
    }
    app__modules__notifications__schemas__________4: {
      name?: string | null
      config?: {
        [key: string]: string
      } | null
      enabled?: boolean | null
    }
    app__modules__notifications__schemas__________5: {
      name: string
      channel_ids: string[]
      default_channel_ids: string[]
      send_mode?: 'parallel' | 'sequential'
      default_content_type?: 'text' | 'markdown' | 'html'
    }
    app__modules__notifications__schemas__________6: {
      name?: string | null
      channel_ids?: string[] | null
      default_channel_ids?: string[] | null
      send_mode?: ('parallel' | 'sequential') | null
      default_content_type?: ('text' | 'markdown' | 'html') | null
      enabled?: boolean | null
    }
    app__modules__notifications__schemas__________7: {
      id: string
      created_at: string
      finished_at: string | null
      interrupted: boolean
      source: string
      token_id: string | null
      token_name: string | null
      resend_of: string | null
      title: string
      content_type: 'text' | 'markdown' | 'html'
      send_mode: 'parallel' | 'sequential'
      channels: components['schemas']['app__modules__notifications__schemas______-Output'][]
      results: components['schemas']['app__modules__notifications__schemas_______'][]
    }
    app__modules__notifications__schemas__________8: {
      items: components['schemas']['app__modules__notifications__schemas__________7'][]
      total: number
    }
    app__modules__notifications__schemas__________9: {
      id: string
      created_at: string
      finished_at: string | null
      interrupted: boolean
      source: string
      token_id: string | null
      token_name: string | null
      resend_of: string | null
      title: string
      content_type: 'text' | 'markdown' | 'html'
      send_mode: 'parallel' | 'sequential'
      channels: components['schemas']['app__modules__notifications__schemas______-Output'][]
      results: components['schemas']['app__modules__notifications__schemas_______'][]
      content: string
    }
    'app__modules__scheduled_tasks__schemas______-Input': {
      name: string
      runtime?: 'python' | 'node' | 'shell'
      script: string
      cron?: string
      timezone?: string
      enabled?: boolean
      environment?: {
        [key: string]: string
      } | null
      notify_on?: 'never' | 'failure' | 'always'
      send_mode?: 'parallel' | 'sequential'
      channel_ids?: string[]
    }
    app__modules__scheduled_tasks__schemas________2: {
      id: string
      name: string
      runtime: string
      script: string
      cron: string
      timezone: string
      enabled: boolean
      environment_keys: string[]
      notify_on: string
      send_mode: 'parallel' | 'sequential'
      channel_ids: string[]
      next_run_at: string | null
      created_at: string
      updated_at: string
    }
    app__modules__scheduled_tasks__schemas________3: {
      id: string
      task_id: string | null
      task_name: string
      trigger: string
      status: string
      output_truncated: boolean
      exit_code: number | null
      error: string | null
      cancel_requested: boolean
      notification_results: {
        [key: string]: unknown
      }[]
      created_at: string
      started_at: string | null
      finished_at: string | null
    }
    app__modules__scheduled_tasks__schemas________4: {
      id: string
      task_id: string | null
      task_name: string
      trigger: string
      status: string
      output_truncated: boolean
      exit_code: number | null
      error: string | null
      cancel_requested: boolean
      notification_results: {
        [key: string]: unknown
      }[]
      created_at: string
      started_at: string | null
      finished_at: string | null
      output: string
    }
    app__modules__site__schemas_______: {
      title?: string
      description?: string
      favicon_enabled?: boolean
      favicon_api?: string
    }
    app__modules__site__schemas_______1: {
      domain?: string
      icp?: string
      police_number?: string
      police_code?: string
    }
    app__modules__site__schemas_______2: {
      title: string
      url: string
      desc?: string
      icon?: string
      weight?: number
      enabled?: boolean
    }
    app__modules__site__schemas_______3: {
      id: string
      title: string
      description?: string
      image?: string
      status?: string
      tags?: string[]
      published?: string
      weight?: number
      link?: components['schemas']['app__modules__site__schemas________6'][]
    }
    app__modules__site__schemas________1: {
      copyright_holder?: string
      icp?: string
      beian_list?: components['schemas']['app__modules__site__schemas_______1'][]
      started_at?: string
    }
    app__modules__site__schemas________2: {
      name: string
      icon?: string
      url: string
    }
    app__modules__site__schemas________3: {
      title?: string
      typewriter_texts?: string[]
    }
    app__modules__site__schemas________4: {
      name?: string
      url?: string
    }
    app__modules__site__schemas________5: {
      id: string
      name: string
      icon?: string
      desc?: string
      weight?: number
      enabled?: boolean
      items?: components['schemas']['app__modules__site__schemas_______2'][]
    }
    app__modules__site__schemas________6: {
      label: string
      icon?: string
      url: string
    }
    app__modules__site__schemas__________1: {
      avatar?: string
      bio?: string
      email?: string
      links?: components['schemas']['app__modules__site__schemas________2'][]
    }
    app__modules__site__schemas__________2: {
      page: components['schemas']['app__modules__site__schemas_______']
      groups?: components['schemas']['app__modules__site__schemas________5'][]
    }
    app__modules__site__schemas__________3: {
      items?: components['schemas']['app__modules__site__schemas_______3'][]
    }
    app__modules__site__schemas__________4: {
      title: string
      description?: string
      footer?: components['schemas']['app__modules__site__schemas________1']
      profile?: components['schemas']['app__modules__site__schemas__________1']
      banner?: components['schemas']['app__modules__site__schemas________3']
      license?: components['schemas']['app__modules__site__schemas________4']
      bookmarks?: components['schemas']['app__modules__site__schemas__________2']
      projects?: components['schemas']['app__modules__site__schemas__________3']
    }
    app__modules__site__schemas__________5: {
      title: string
      description?: string
      footer?: components['schemas']['app__modules__site__schemas________1']
      profile?: components['schemas']['app__modules__site__schemas__________1']
      banner?: components['schemas']['app__modules__site__schemas________3']
      license?: components['schemas']['app__modules__site__schemas________4']
      bookmarks?: components['schemas']['app__modules__site__schemas__________2']
      projects?: components['schemas']['app__modules__site__schemas__________3']
      author: string
      site_url: string
    }
    'app__modules__sponsor__schemas______-Input': {
      name?: string
      icon?: string
      qr_code?: string
      link?: string
      description?: string
      enabled?: boolean
    }
    'app__modules__sponsor__schemas______-Output': {
      name: string
      icon: string
      qr_code: string
      link: string
      description: string
      enabled: boolean
    }
    app__modules__sponsor__schemas__________1: {
      title?: string
      description?: string
      usage?: string
      show_sponsors_list?: boolean
      show_button_in_post?: boolean
      methods?: components['schemas']['app__modules__sponsor__schemas______-Input'][]
    }
    app__modules__sponsor__schemas__________2: {
      name: string
      amount?: string | null
      sponsored_at?: string | null
      sort_order?: number
    }
    app__modules__sponsor__schemas__________3: {
      name?: string | null
      amount?: string | null
      sponsored_at?: string | null
      sort_order?: number | null
    }
    app__modules__sponsor__schemas__________4: {
      id: string
      name: string
      amount?: string | null
      sponsored_at?: string | null
      sort_order?: number
      created_at: string
      updated_at: string
    }
    app__modules__sponsor__schemas__________5: {
      title?: string
      description?: string
      usage?: string
      show_sponsors_list?: boolean
      show_button_in_post?: boolean
      methods?: components['schemas']['app__modules__sponsor__schemas______-Output'][]
      sponsors?: components['schemas']['app__modules__sponsor__schemas__________4'][]
    }
    app__modules__sponsor__schemas__________6: {
      title?: string
      description?: string
      usage?: string
      show_sponsors_list?: boolean
      show_button_in_post?: boolean
      methods?: components['schemas']['app__modules__sponsor__schemas______-Output'][]
      updated_at?: string | null
    }
    app__modules__system__backup______: {
      id: string
      target: 'local' | 'r2'
      started_at: string
      finished_at: string | null
      status: 'running' | 'success' | 'failed'
      message: string
      object_count: number
      size: number
      sha256: string
      location: string
    }
    app__modules__system__backup_api________: {
      target: 'local' | 'r2'
    }
    app__modules__system__schemas__SSG______2: {
      configured: boolean
      reachable: boolean
      update_mode: 'on_publish' | 'scheduled'
      schedule_interval_minutes: number
      status: string
      pending?: boolean
      last_started_at?: string | null
      last_finished_at?: string | null
      last_reason?: string | null
      last_result?: {
        [key: string]: unknown
      } | null
      last_error?: string | null
    }
    app__modules__system__schemas__SSG______3: {
      accepted: boolean
      status: string
      mode: string
    }
    app__modules__system__schemas_______: {
      total_articles: number
      total_views: number
      total_todos: number
      current_month_bill_income_cent?: number
      current_month_bill_expense_cent?: number
      current_month_bill_net_cent?: number
      current_month_bill_record_count?: number
      recent_views?: {
        [key: string]: unknown
      }[]
    }
    'app__modules__system__schemas________-Input': {
      site_author?: string | null
      comments_enabled?: boolean | null
      comments_hidden?: boolean | null
      comments_require_approval?: boolean | null
      tools_enabled?: boolean | null
      ai_chat_enabled?: boolean | null
      feed_show_unpublished?: boolean | null
      ssg_update_mode?: ('on_publish' | 'scheduled') | null
      ssg_schedule_interval_minutes?: number | null
    }
    app__modules__system__schemas________1: {
      total_articles: number
      total_categories: number
      total_tags: number
      total_words: number
      last_published_at?: string | null
    }
    app__modules__system__schemas________2: {
      cpu_percent: number
      memory_total_gb: number
      memory_used_gb: number
      memory_percent: number
      disk_total_gb: number
      disk_used_gb: number
      disk_percent: number
      uptime_seconds: number
      health: components['schemas']['app__modules__system__schemas__________3']
      runtime: components['schemas']['app__modules__system__schemas_____________3']
    }
    'app__modules__system__schemas__________-Input': {
      path?: string
      article_id?: string | null
    }
    app__modules__system__schemas__________2: {
      status: string
      detail?: string | null
    }
    app__modules__system__schemas__________3: {
      status: string
      checked_at: string
      database: components['schemas']['app__modules__system__schemas__________2']
      redis: components['schemas']['app__modules__system__schemas__________2']
      minio: components['schemas']['app__modules__system__schemas__________2']
    }
    app__modules__system__schemas__________4: {
      site_author?: string
      comments_enabled?: boolean
      comments_hidden?: boolean
      comments_require_approval?: boolean
      tools_enabled?: boolean
      ai_chat_enabled?: boolean
      feed_show_unpublished?: boolean
      ssg_update_mode?: 'on_publish' | 'scheduled'
      ssg_schedule_interval_minutes?: number
    }
    app__modules__system__schemas____________2: {
      start_date: string
      end_date: string
      max_completed_count: number
      total_completed_count: number
      max_score: number
      total_score: number
      days: components['schemas']['app__modules__system__schemas_____________2'][]
    }
    app__modules__system__schemas____________3: {
      id: string
      ip: string
      user_agent: string
      path: string
      visit_count: number
      first_visited_at: string
      last_visited_at: string
    }
    app__modules__system__schemas____________4: {
      items?: components['schemas']['app__modules__system__schemas____________3'][]
      total: number
      page: number
      page_size: number
      pages: number
      total_visits: number
      unique_visitors: number
    }
    app__modules__system__schemas____________5: {
      method: string
      path: string
      count: number
      last_status_code: number
      last_happened_at: string
      max_duration_ms: number
      avg_duration_ms: number
      detail?: string | null
    }
    app__modules__system__schemas____________6: {
      method: string
      path: string
      status_code: number
      duration_ms: number
      happened_at: string
      detail?: string | null
    }
    app__modules__system__schemas____________7: {
      site_author?: string
      comments_enabled?: boolean
      comments_hidden?: boolean
      tools_enabled?: boolean
      ai_chat_enabled?: boolean
    }
    app__modules__system__schemas_____________1: {
      todo_id: string
      title: string
      completed_count: number
      normalized_score: number
    }
    app__modules__system__schemas_____________2: {
      date: string
      completed_count: number
      score: number
      items: components['schemas']['app__modules__system__schemas_____________1'][]
    }
    app__modules__system__schemas_____________3: {
      recent_window_minutes: number
      slow_request_threshold_ms: number
      error_count?: number
      slow_request_count?: number
      top_error_routes?: components['schemas']['app__modules__system__schemas____________5'][]
      top_slow_routes?: components['schemas']['app__modules__system__schemas____________5'][]
      recent_errors?: components['schemas']['app__modules__system__schemas____________6'][]
      recent_slow_requests?: components['schemas']['app__modules__system__schemas____________6'][]
    }
    'app__modules__users__schemas______-Input': {
      username?: string | null
      about?: string | null
    }
    'app__modules__users__schemas______-Output': {
      id: string
      username: string
      about?: string | null
      created_at: string
    }
    'app__modules__users__schemas________-Input': {
      current_password: string
      new_password: string
    }
    'app__modules__users__schemas________-Output': {
      id: string
    }
    app__modules__users__schemas__________: {
      id: string
      about?: string | null
      created_at: string
    }
    app__shared__kernel__pagination__PaginatedResponse________1: {
      items: components['schemas']['app__modules__materials__schemas______-Output'][]
      total: number
      page: number
      page_size: number
      pages: number
    }
    app__shared__kernel__pagination__PaginatedResponse________2: {
      items: components['schemas']['app__modules__comments__schemas______-Output'][]
      total: number
      page: number
      page_size: number
      pages: number
    }
  }
  responses: never
  parameters: never
  requestBodies: never
  headers: never
  pathItems: never
}
export type $defs = Record<string, never>
export interface operations {
  health_check_api_v1_health_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas__________3']
        }
      }
    }
  }
  '\u83B7\u53D6\u8BA4\u8BC1\u80FD\u529B_api_v1_auth_capabilities_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__schemas________']
        }
      }
    }
  }
  login_api_v1_auth_login_post: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__schemas______']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u767B\u51FA\u5F53\u524D\u7528\u6237_api_v1_auth_logout_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  '\u5217\u51FA\u6D4F\u89C8\u5668\u4F1A\u8BDD_api_v1_auth_browser_sessions_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['__________'][]
        }
      }
    }
  }
  '\u5220\u9664\u5168\u90E8\u6D4F\u89C8\u5668\u4F1A\u8BDD_api_v1_auth_browser_sessions_delete': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  '\u5220\u9664\u6D4F\u89C8\u5668\u4F1A\u8BDD_api_v1_auth_browser_sessions__session_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        session_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u8BBF\u95EE\u51ED\u8BC1_api_v1_auth_credentials_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__credentials_api________'][]
        }
      }
    }
  }
  login_device_api_v1_auth_device_login_post: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__device_schemas________-Input']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__device_schemas__________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u684C\u9762\u7AEF\u4EE4\u724C_api_v1_auth_device_token_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__device_schemas___________-Input']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__device_schemas_____________2']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  logout_device_api_v1_auth_device_logout_post: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  '\u5217\u51FA\u8BBE\u5907\u4F1A\u8BDD_api_v1_auth_device_sessions_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__device_schemas_____________3'][]
        }
      }
    }
  }
  '\u5220\u9664\u5168\u90E8\u8BBE\u5907\u4F1A\u8BDD_api_v1_auth_device_sessions_delete': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  '\u5220\u9664\u8BBE\u5907\u4F1A\u8BDD_api_v1_auth_device_sessions__session_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        session_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FAMCP\u4EE4\u724C_api_v1_auth_mcp_token_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__credential_schemas__MCP____'][]
        }
      }
    }
  }
  '\u521B\u5EFAMCP\u4EE4\u724C_api_v1_auth_mcp_token_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['MCP______-Input']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['MCP______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u540A\u9500MCP\u4EE4\u724C_api_v1_auth_mcp_token__credential_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        credential_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  oidc_authorize_api_v1_auth_oidc_authorize_get: {
    parameters: {
      query?: {
        redirect?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  oidc_callback_api_v1_auth_oidc_callback_get: {
    parameters: {
      query?: {
        code?: string | null
        state?: string | null
        error?: string | null
        error_description?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D1\u8D77\u626B\u7801\u767B\u5F55_api_v1_auth_qr_start_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__qr_schemas____________3']
        }
      }
    }
  }
  '\u8F6E\u8BE2\u626B\u7801\u767B\u5F55_api_v1_auth_qr_poll_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__qr_schemas____________1']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__qr_schemas____________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u67E5\u770B\u626B\u7801\u767B\u5F55\u8BF7\u6C42_api_v1_auth_qr_inspect_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__qr_schemas____________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__qr_schemas____________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u786E\u8BA4\u626B\u7801\u767B\u5F55_api_v1_auth_qr_approve_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__qr_schemas____________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__qr_schemas____________6']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8BA4\u8BC1\u8BBE\u7F6E_api_v1_auth_settings_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__settings_schemas________-Output']
        }
      }
    }
  }
  '\u4FDD\u5B58\u8BA4\u8BC1\u8BBE\u7F6E_api_v1_auth_settings_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__settings_schemas________-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__auth__settings_schemas________-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FAWebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['WebDAV____'][]
        }
      }
    }
  }
  '\u521B\u5EFAWebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__webdav_api__WebDAV________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['WebDAV______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664WebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials__credential_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        credential_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4FEE\u6539WebDAV\u51ED\u8BC1_api_v1_auth_webdav_credentials__credential_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        credential_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__auth__webdav_api__WebDAV________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['WebDAV____']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  'AI\u804A\u5929_api_v1_ai_chat_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__ai_chat__schemas__AI______2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6AI\u8BBE\u7F6E_api_v1_ai_settings_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__ai_chat__schemas__AI______5']
        }
      }
    }
  }
  '\u4FDD\u5B58AI\u8BBE\u7F6E_api_v1_ai_settings_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__ai_chat__schemas__AI______3']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__ai_chat__schemas__AI______5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6AI\u5DE5\u5177\u6A21\u5757_api_v1_ai_tool_modules_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__ai_chat__schemas__AI________2'][]
        }
      }
    }
  }
  '\u83B7\u53D6AI\u6A21\u578B_api_v1_ai_models_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['AI______-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__ai_chat__schemas__AI______6'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6D4B\u8BD5AI\u914D\u7F6E_api_v1_ai_test_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__ai_chat__schemas__AI______4']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__ai_chat__schemas__AI______7']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6AI\u8C03\u7528\u65E5\u5FD7_api_v1_ai_logs_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        sort_by?:
          | 'created_at'
          | 'api_format'
          | 'model'
          | 'status'
          | 'duration_ms'
          | 'first_token_ms'
          | 'message_count'
          | 'total_tokens'
          | 'tool_calls'
        sort_order?: 'asc' | 'desc'
        status?: ('running' | 'success' | 'error' | 'cancelled' | 'incomplete') | null
        source?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__ai_chat__schemas__AI________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8282\u5047\u65E5\u65E5\u5386\u5E74\u4EFD_api_v1_calendar_years__year__get': {
    parameters: {
      query?: never
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path: {
        year: number
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HolidayCalendarYearRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  get_me_api_v1_users_me_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__users__schemas______-Output']
        }
      }
    }
  }
  update_me_api_v1_users_me_patch: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__users__schemas______-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__users__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  get_owner_api_v1_users_owner_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__users__schemas__________']
        }
      }
    }
  }
  '\u4FEE\u6539\u6211\u7684\u5BC6\u7801_api_v1_users_me_password_patch': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__users__schemas________-Input']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5EFA\u8BAE\u6587\u7AE0\u5143\u4FE1\u606F_api_v1_articles_ai_suggest_metadata_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['__AI_______-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['__AI_______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  'AI\u6DA6\u8272\u6587\u7AE0\u6B63\u6587_api_v1_articles_ai_polish_content_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['__AI______-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['__AI______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5BFC\u5165\u6587\u7AE0_api_v1_articles_import_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas__________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u6587\u7AE0\u56FE\u7247_api_v1_articles__article_id__images__image_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
        image_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  list_all_meta_api_v1_articles_all_meta_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas_________-Output'][]
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u7AE0_api_v1_articles_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        category?: string | null
        tag?: string | null
        search?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['PaginatedResponse']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u6587\u7AE0_api_v1_articles_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas________3']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6211\u7684\u6587\u7AE0_api_v1_articles_my_list_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        is_deleted?: boolean
        organization_state?: string | null
        search?: string | null
        status?: string | null
        tag_ids?: string[] | null
        sort_by?: string
        sort_order?: string
        category?: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['PaginatedResponse']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6211\u7684\u6587\u7AE0\u5206\u7C7B_api_v1_articles_my_categories_get': {
    parameters: {
      query?: {
        is_deleted?: boolean
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________8'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u6211\u7684\u6587\u7AE0_api_v1_articles_my__article_id__get': {
    parameters: {
      query?: {
        is_deleted?: boolean
      }
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6587\u7AE0\u8F6C\u5F85\u529E_api_v1_articles_my__article_id__convert_todo_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas___________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________6']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6587\u7AE0\u8F6C\u8D44\u6599_api_v1_articles_my__article_id__convert_material_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas___________2']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________6']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u7BA1\u7406\u535A\u5BA2\u5217\u8868_api_v1_articles_blog_manage_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        search?: string | null
        state?: string
        visibility?: string | null
        has_cover?: boolean | null
        sort_by?: string
        sort_order?: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u9884\u89C8\u535A\u5BA2\u5FEB\u7167_api_v1_articles_blog__article_id__snapshot_get': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D1\u5E03\u535A\u5BA2\u5FEB\u7167_api_v1_articles_blog__article_id__publish_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas__________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u535A\u5BA2\u53EF\u89C1\u6027_api_v1_articles_blog__article_id__visibility_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas___________3']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u64A4\u4E0B\u535A\u5BA2_api_v1_articles_blog__article_id__withdraw_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  get_article_api_v1_articles__slug__get: {
    parameters: {
      query?: never
      header?: never
      path: {
        slug: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  view_article_api_v1_articles__slug__view_post: {
    parameters: {
      query?: never
      header?: never
      path: {
        slug: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________7']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  like_article_api_v1_articles__slug__like_post: {
    parameters: {
      query?: never
      header?: never
      path: {
        slug: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________8']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  unlike_article_api_v1_articles__slug__like_delete: {
    parameters: {
      query?: never
      header?: never
      path: {
        slug: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________8']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u6587\u7AE0\u76F8\u5173_api_v1_articles__slug__related_get': {
    parameters: {
      query?: never
      header?: never
      path: {
        slug: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________10']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u6587\u7AE0\u8349\u7A3F_api_v1_articles_draft_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: {
      content: {
        'application/json':
          components['schemas']['app__modules__articles__schemas__________3'] | null
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u6587\u7AE0_api_v1_articles__article_id__delete': {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u6587\u7AE0_api_v1_articles__article_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas________4']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5207\u6362\u6587\u7AE0\u7F6E\u9876_api_v1_articles__article_id__pinned_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas__________4']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4E0A\u4F20\u6587\u7AE0\u56FE\u7247_api_v1_articles__article_id__images_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'multipart/form-data': components['schemas']['Body________api_v1_articles__article_id__images_post']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________11']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u7AE0\u56FE\u7247_api_v1_articles_my__article_id__images_get': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas__________11'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u6587\u7AE0_api_v1_articles__article_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        article_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u5206\u7C7B_api_v1_categories_get': {
    parameters: {
      query?: never
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________8'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u5206\u7C7B_api_v1_categories_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas________5']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________8']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u5168\u90E8\u5206\u7C7B_api_v1_categories_all_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________8'][]
        }
      }
    }
  }
  '\u5220\u9664\u5206\u7C7B_api_v1_categories__category_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        category_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6807\u7B7E_api_v1_tags_get': {
    parameters: {
      query?: never
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________7'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u6807\u7B7E_api_v1_tags_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__articles__schemas________6']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________7']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u5168\u90E8\u6807\u7B7E_api_v1_tags_all_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__articles__schemas________7'][]
        }
      }
    }
  }
  '\u5220\u9664\u6807\u7B7E_api_v1_tags__tag_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        tag_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u8D44\u6599\u6807\u7B7E_api_v1_materials_tags_get': {
    parameters: {
      query?: {
        is_deleted?: boolean
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__materials__schemas__________2'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u8D44\u6599_api_v1_materials_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        status?: string | null
        type?: string | null
        tag?: string | null
        keyword?: string | null
        is_deleted?: boolean
        sort_by?: string | null
        sort_order?: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__shared__kernel__pagination__PaginatedResponse________1']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u8D44\u6599_api_v1_materials_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__materials__schemas________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__materials__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  get_material_api_v1_materials__material_id__get: {
    parameters: {
      query?: never
      header?: never
      path: {
        material_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__materials__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u8D44\u6599_api_v1_materials__material_id__delete': {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        material_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u8D44\u6599_api_v1_materials__material_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        material_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__materials__schemas________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__materials__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u8D44\u6599_api_v1_materials__material_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        material_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__materials__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6279\u91CF\u66F4\u65B0\u8D44\u6599\u72B6\u6001_api_v1_materials_batch_status_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__materials__schemas__________']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u5F85\u529E\u63D0\u9192\u8BBE\u7F6E_api_v1_todos_reminder_settings_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['ReminderSettings']
        }
      }
    }
  }
  '\u66F4\u65B0\u5F85\u529E\u63D0\u9192\u8BBE\u7F6E_api_v1_todos_reminder_settings_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['ReminderSettings']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  list_todo_tags_api_v1_todos_tags_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoTagRead'][]
        }
      }
    }
  }
  list_todos_api_v1_todos_get: {
    parameters: {
      query?: {
        status?: components['schemas']['TodoStatus'] | null
        tag?: string | null
        is_deleted?: boolean
        is_pinned?: boolean | null
        sort_by?: string
        sort_desc?: boolean
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoRead'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  create_todo_api_v1_todos_post: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['TodoCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  delete_todo_api_v1_todos__todo_id__delete: {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        todo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  update_todo_api_v1_todos__todo_id__patch: {
    parameters: {
      query?: never
      header?: never
      path: {
        todo_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['TodoUpdate']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  toggle_pin_api_v1_todos__todo_id__toggle_pin_post: {
    parameters: {
      query?: never
      header?: never
      path: {
        todo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  complete_todo_api_v1_todos__todo_id__complete_post: {
    parameters: {
      query?: {
        occurred_on?: string | null
      }
      header?: never
      path: {
        todo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D6\u6D88\u5B8C\u6210\u5F85\u529E_api_v1_todos__todo_id__uncomplete_post': {
    parameters: {
      query?: {
        occurred_on?: string | null
      }
      header?: never
      path: {
        todo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  restore_todo_api_v1_todos__todo_id__restore_post: {
    parameters: {
      query?: never
      header?: never
      path: {
        todo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['TodoRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8D26\u5355\u8D26\u6237\u5217\u8868_api_v1_bills_accounts_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillAccountRead'][]
        }
      }
    }
  }
  '\u521B\u5EFA\u8D26\u5355\u8D26\u6237_api_v1_bills_accounts_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillAccountCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillAccountRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  remove_bill_account_api_v1_bills_accounts__account_id__delete: {
    parameters: {
      query?: never
      header?: never
      path: {
        account_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  patch_bill_account_api_v1_bills_accounts__account_id__patch: {
    parameters: {
      query?: never
      header?: never
      path: {
        account_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillAccountUpdate']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillAccountRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8D26\u5355\u5206\u7C7B\u5217\u8868_api_v1_bills_categories_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillCategoryRead'][]
        }
      }
    }
  }
  '\u521B\u5EFA\u8D26\u5355\u5206\u7C7B_api_v1_bills_categories_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillCategoryCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillCategoryRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u79FB\u9664\u8D26\u5355\u5206\u7C7B_api_v1_bills_categories__category_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        category_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  patch_bill_category_api_v1_bills_categories__category_id__patch: {
    parameters: {
      query?: never
      header?: never
      path: {
        category_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillCategoryUpdate']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillCategoryRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8D26\u5355\u6A21\u677F\u5217\u8868_api_v1_bills_templates_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillTemplateRead'][]
        }
      }
    }
  }
  '\u521B\u5EFA\u8D26\u5355\u6A21\u677F_api_v1_bills_templates_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillTemplateCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillTemplateRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u79FB\u9664\u8D26\u5355\u6A21\u677F_api_v1_bills_templates__template_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        template_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  patch_bill_template_api_v1_bills_templates__template_id__patch: {
    parameters: {
      query?: never
      header?: never
      path: {
        template_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillTemplateUpdate']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillTemplateRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u751F\u6210\u8D26\u5355\u6A21\u677F\u63A5\u53E3_api_v1_bills_templates_generate_post': {
    parameters: {
      query?: {
        month?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillTemplateGenerateResultRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8D26\u5355\u8BB0\u5F55\u5217\u8868_api_v1_bills_records_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        month?: string | null
        type?: string | null
        account_id?: string | null
        category_id?: string | null
        keyword?: string | null
        sort_by?: 'occurred_at' | 'type' | 'amount_cent' | 'account' | 'category' | 'merchant'
        sort_order?: 'asc' | 'desc'
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['PaginatedResponse']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u8D26\u5355\u8BB0\u5F55_api_v1_bills_records_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillRecordCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillRecordRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  remove_bill_record_api_v1_bills_records__record_id__delete: {
    parameters: {
      query?: never
      header?: never
      path: {
        record_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  patch_bill_record_api_v1_bills_records__record_id__patch: {
    parameters: {
      query?: never
      header?: never
      path: {
        record_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['BillRecordUpdate']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillRecordRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  get_month_summary_api_v1_bills_summary_get: {
    parameters: {
      query?: {
        month?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['BillMonthSummaryRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u7BA1\u7406\u8BC4\u8BBA_api_v1_comments_admin_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        status?: string | null
        is_deleted?: boolean
        path?: string | null
        search?: string | null
        sort_by?: 'created_at' | 'like_count' | 'nickname' | 'target_title'
        sort_order?: 'asc' | 'desc'
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas____________2']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6279\u91CF\u64CD\u4F5C\u8BC4\u8BBA_api_v1_comments_admin_batch_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__comments__schemas__________-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas____________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u8BC4\u8BBA_api_v1_comments_admin__comment_id__delete': {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        comment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u8BC4\u8BBA\u72B6\u6001_api_v1_comments_admin__comment_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        comment_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__comments__schemas__________1']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas__________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u56DE\u590D\u8BC4\u8BBA_api_v1_comments_admin__comment_id__reply_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        comment_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__comments__schemas__________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas__________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u8BC4\u8BBA_api_v1_comments_admin__comment_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        comment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas__________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u8BC4\u8BBA_api_v1_comments_get': {
    parameters: {
      query: {
        path: string
        page?: number
        page_size?: number
        sort?: 'newest' | 'oldest' | 'hot'
        include_pending?: boolean
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__shared__kernel__pagination__PaginatedResponse________2']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D1\u8868\u8BC4\u8BBA_api_v1_comments_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__comments__schemas______-Input']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas__________6']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u70B9\u8D5E\u8BC4\u8BBA_api_v1_comments__comment_id__like_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        comment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas__________7']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D6\u6D88\u70B9\u8D5E\u8BC4\u8BBA_api_v1_comments__comment_id__like_delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        comment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__comments__schemas__________7']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4ED3\u5E93\u5217\u8868_api_v1_files_protocols_git_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
    }
  }
  '\u521B\u5EFA\u4ED3\u5E93_api_v1_files_protocols_git_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['GitCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8BBE\u7F6E\u4ED3\u5E93\u72B6\u6001_api_v1_files_protocols_git__repo_id__enabled_put': {
    parameters: {
      query: {
        enabled: boolean
      }
      header?: never
      path: {
        repo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u751F\u6210\u4EE4\u724C_api_v1_files_protocols_git__repo_id__tokens_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        repo_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['GitTokenCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u540A\u9500\u4EE4\u724C_api_v1_files_protocols_git__repo_id__tokens__token_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        repo_id: string
        token_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8BFB\u53D6\u5386\u53F2_api_v1_files_protocols_git__repo_id__history_get': {
    parameters: {
      query?: never
      header?: never
      path: {
        repo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5BFC\u51FA\u5386\u53F2_api_v1_files_protocols_git__repo_id__bundle_get': {
    parameters: {
      query?: never
      header?: never
      path: {
        repo_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u67E5\u770B\u5DEE\u5F02_api_v1_files_protocols_git__repo_id__changes_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        repo_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['GitRevision']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u5386\u53F2_api_v1_files_protocols_git__repo_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        repo_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['GitRestore']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u6587\u4EF6\u534F\u8BAE\u8BBE\u7F6E_api_v1_files_protocols_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['ProtocolSettingsRead']
        }
      }
    }
  }
  '\u521B\u5EFA\u6587\u4EF6\u7A7A\u95F4_api_v1_files_protocols_spaces_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['SpaceCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': string
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u6587\u4EF6\u7A7A\u95F4_api_v1_files_protocols_spaces__space_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        space_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFAS3\u51ED\u8BC1_api_v1_files_protocols_credentials_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['CredentialCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['CredentialCreated']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u540A\u9500S3\u51ED\u8BC1_api_v1_files_protocols_credentials__credential_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        credential_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8D44\u6E90\u7BA1\u7406\u5668\u6570\u636E_api_v1_files_explorer_get': {
    parameters: {
      query?: {
        folder_id?: string | null
        folders_only?: boolean
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileExplorerRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8D44\u6E90\u5206\u9875_api_v1_files_explorer_page_get': {
    parameters: {
      query?: {
        view?: 'files' | 'article-images' | 'moment-images' | 'media-assets'
        sort?: 'name-asc' | 'name-desc' | 'time-asc' | 'time-desc' | 'size-asc' | 'size-desc'
        folder_id?: string | null
        keyword?: string
        offset?: number
        limit?: number
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FilePageRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u641C\u7D22\u8D44\u6E90_api_v1_files_search_get': {
    parameters: {
      query: {
        keyword: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileSearchRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u56DE\u6536\u7AD9\u8D44\u6E90_api_v1_files_trash_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileTrashRead']
        }
      }
    }
  }
  '\u4E0B\u8F7D\u5F52\u6863_api_v1_files_archive_download_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['FileArchiveRequest']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4E0A\u4F20\u6587\u4EF6_api_v1_files_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'multipart/form-data': components['schemas']['Body______api_v1_files_post']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u6587\u4EF6\u5939_api_v1_files_folders_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['FileFolderCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileFolderRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u91CD\u547D\u540D\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__rename_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        folder_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['FileFolderRename']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileFolderRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u79FB\u52A8\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__move_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        folder_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['FileFolderMove']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileFolderRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        folder_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        folder_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5F7B\u5E95\u5220\u9664\u6587\u4EF6\u5939_api_v1_files_folders__folder_id__purge_delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        folder_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u79FB\u52A8\u6587\u4EF6_api_v1_files__file_id__move_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['FileMove']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u91CD\u547D\u540D\u6587\u4EF6_api_v1_files__file_id__rename_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['FileRename']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['FileRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u6587\u4EF6_api_v1_files__file_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u6587\u4EF6_api_v1_files__file_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5F7B\u5E95\u5220\u9664\u6587\u4EF6_api_v1_files__file_id__purge_delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u5A31\u7C7B\u578B_api_v1_media_types_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas_______'][]
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u5A31\u5B50\u5206\u7C7B_api_v1_media_genres_get': {
    parameters: {
      query?: {
        media_type?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas_______'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u5A31\u6807\u7B7E_api_v1_media_tags_get': {
    parameters: {
      query?: {
        media_type?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas_______'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u5A31\u4E2A\u4EBA\u6807\u7B7E_api_v1_media_personal_tags_get': {
    parameters: {
      query?: {
        media_type?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas_______'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u5A31\u521B\u4F5C\u8005\u5EFA\u8BAE_api_v1_media_creators_get': {
    parameters: {
      query?: {
        keyword?: string | null
        limit?: number
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas_________'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6587\u5A31_api_v1_media_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        media_type?: string | null
        status?: string | null
        rating?: number | null
        keyword?: string | null
        genre?: string | null
        tag?: string | null
        personal_tag?: string | null
        is_deleted?: boolean
        sort_by?:
          | (
              | 'updated_at'
              | 'created_at'
              | 'deleted_at'
              | 'title'
              | 'media_type'
              | 'status'
              | 'rating'
              | 'creator'
              | 'genres'
              | 'tags'
              | 'personal_tags'
              | 'is_visible'
              | 'release_date'
            )
          | null
        sort_order?: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u6587\u5A31_api_v1_media_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__media__schemas__________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u641C\u7D22\u5916\u90E8\u6587\u5A31_api_v1_media_external_search_get': {
    parameters: {
      query: {
        keyword: string
        media_type?: string | null
        provider?: string | null
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas____________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u5916\u90E8\u6587\u5A31\u8BE6\u60C5_api_v1_media_external__provider___external_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        provider: string
        external_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________6']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u6587\u5A31\u6570\u636E\u6E90\u8BBE\u7F6E_api_v1_media_sources_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__source_schemas_____________3']
        }
      }
    }
  }
  '\u66F4\u65B0\u6587\u5A31\u6570\u636E\u6E90\u914D\u7F6E_api_v1_media_sources_patch': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__media__source_schemas_____________1']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__source_schemas_____________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6D4B\u8BD5\u6587\u5A31\u6570\u636E\u6E90\u8FDE\u63A5_api_v1_media_sources__provider__test_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        provider: string
      }
      cookie?: never
    }
    requestBody?: {
      content: {
        'application/json':
          components['schemas']['app__modules__media__source_schemas_____________2'] | null
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__source_schemas_____________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4ECE\u5916\u90E8\u5019\u9009\u5BFC\u5165\u6587\u5A31_api_v1_media_import_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__media__schemas____________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u540C\u6B65B\u7AD9\u8FFD\u756A_api_v1_media_import_bilibili_sync_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['B_______-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['B_______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u63D0\u4EA4\u5916\u90E8\u5BFC\u5165_api_v1_media_import_commit_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__media__import_schemas__________-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__import_schemas____________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u516C\u5F00\u6587\u5A31_api_v1_media_public_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        media_type?: string | null
        status?: string | null
        rating?: number | null
        keyword?: string | null
        genre?: string | null
        tag?: string | null
        personal_tag?: string | null
      }
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u5F00\u6587\u5A31\u8BE6\u60C5_api_v1_media_public__media_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        media_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u6587\u5A31\u8BE6\u60C5_api_v1_media__media_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        media_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u6587\u5A31_api_v1_media__media_id__delete': {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        media_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u6587\u5A31_api_v1_media__media_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        media_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__media__schemas__________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4ECE\u5916\u90E8URL\u5BFC\u5165\u5C01\u9762_api_v1_media__media_id__assets_import_cover_post': {
    parameters: {
      query?: {
        localize?: boolean
      }
      header?: never
      path: {
        media_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__media__schemas____________2']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4E0A\u4F20\u672C\u5730\u5C01\u9762_api_v1_media__media_id__assets_upload_cover_post': {
    parameters: {
      query?: {
        set_primary?: boolean
      }
      header?: never
      path: {
        media_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'multipart/form-data': components['schemas']['Body________api_v1_media__media_id__assets_upload_cover_post']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u6587\u5A31_api_v1_media__media_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        media_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__media__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  blog_stats_api_v1_stats_blog_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas________1']
        }
      }
    }
  }
  dashboard_stats_api_v1_stats_dashboard_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas_______']
        }
      }
    }
  }
  todo_completion_history_api_v1_stats_todos_completion_history_get: {
    parameters: {
      query: {
        start_date: string
        end_date: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas____________2']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  post_pageview_api_v1_stats_pageview_post: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__system__schemas__________-Input']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  visitor_access_list_api_v1_stats_visitors_get: {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        keyword?: string | null
        sort_by?: 'last_visited_at' | 'first_visited_at' | 'visit_count'
        sort_order?: 'asc' | 'desc'
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas____________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  system_status_api_v1_system_status_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas________2']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u5F00\u8BBE\u7F6E_api_v1_system_public_settings_get': {
    parameters: {
      query?: never
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas____________7']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  get_settings_api_v1_system_settings_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas__________4']
        }
      }
    }
  }
  patch_settings_api_v1_system_settings_patch: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__system__schemas________-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  get_ssg_status_api_v1_system_ssg_status_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas__SSG______2']
        }
      }
    }
  }
  rebuild_ssg_api_v1_system_ssg_rebuild_post: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['SSG____-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__schemas__SSG______3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u5907\u4EFD\u914D\u7F6E_api_v1_system_backups_r2_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['R2__-Output'] | null
        }
      }
    }
  }
  '\u4FDD\u5B58\u5907\u4EFD\u914D\u7F6E_api_v1_system_backups_r2_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['R2__-Input']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6E05\u9664\u5907\u4EFD\u914D\u7F6E_api_v1_system_backups_r2_delete': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  '\u5907\u4EFD\u5386\u53F2_api_v1_system_backups_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__backup______'][]
        }
      }
    }
  }
  '\u53D1\u8D77\u5907\u4EFD_api_v1_system_backups_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__system__backup_api________']
      }
    }
    responses: {
      202: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__system__backup______']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4E0B\u8F7D\u5907\u4EFD_api_v1_system_backups__job_id__download_get': {
    parameters: {
      query?: never
      header?: never
      path: {
        job_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u5907\u4EFD\u8BB0\u5F55_api_v1_system_backups__job_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        job_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  widget_summary_api_v1_widget_summary_get: {
    parameters: {
      query?: {
        limit?: number
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json':
            | components['schemas']['WidgetSummaryRead']
            | components['schemas']['WidgetPublicSummaryRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u5F00\u516C\u544A_api_v1_announcements_public_get': {
    parameters: {
      query?: {
        limit?: number
      }
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['AnnouncementPublicRead'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u6700\u65B0\u516C\u544A_api_v1_announcements_public_latest_get': {
    parameters: {
      query?: never
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['AnnouncementPublicRead'] | null
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u516C\u544A_api_v1_announcements_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        is_deleted?: boolean
        is_active?: boolean | null
        search?: string | null
        content_state?: string
        sort_by?: string
        sort_order?: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['AnnouncementListRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u516C\u544A_api_v1_announcements_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['AnnouncementCreate']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['AnnouncementRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u544A_api_v1_announcements__announcement_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        announcement_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['AnnouncementRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u516C\u544A_api_v1_announcements__announcement_id__delete': {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        announcement_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u516C\u544A_api_v1_announcements__announcement_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        announcement_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['AnnouncementUpdate']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['AnnouncementRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6E05\u7A7A\u516C\u544A\u56DE\u6536\u7AD9_api_v1_announcements_trash_delete': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  '\u6062\u590D\u516C\u544A_api_v1_announcements__announcement_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        announcement_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['AnnouncementRead']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u53CB\u94FE_api_v1_friend_links_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        status?: string | null
        is_deleted?: boolean
        search?: string | null
        category?: string | null
        uncategorized?: boolean
        is_auto_exchange?: boolean | null
        sort_by?:
          | (
              | 'name'
              | 'url'
              | 'description'
              | 'status'
              | 'category'
              | 'contact_name'
              | 'is_auto_exchange'
              | 'created_at'
              | 'updated_at'
              | 'deleted_at'
            )
          | null
        sort_order?: 'asc' | 'desc'
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u521B\u5EFA\u53CB\u94FE_api_v1_friend_links_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__friend_links__schemas________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u53CB\u94FE\u5206\u7C7B_api_v1_friend_links_categories_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': string[]
        }
      }
    }
  }
  '\u5217\u51FA\u516C\u5F00\u53CB\u94FE_api_v1_friend_links_public_get': {
    parameters: {
      query?: never
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas__________5'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u53CB\u94FE_api_v1_friend_links__friend_link_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        friend_link_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u53CB\u94FE_api_v1_friend_links__friend_link_id__delete': {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        friend_link_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u53CB\u94FE_api_v1_friend_links__friend_link_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        friend_link_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__friend_links__schemas________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u53CB\u94FE_api_v1_friend_links__friend_link_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        friend_link_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4EA4\u6362\u53CB\u94FE_api_v1_friend_links_exchange_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__friend_links__schemas________-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': {
            [key: string]: unknown
          }
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6279\u51C6\u53CB\u94FE_api_v1_friend_links__friend_link_id__approve_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        friend_link_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u62D2\u7EDD\u53CB\u94FE_api_v1_friend_links__friend_link_id__reject_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        friend_link_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__friend_links__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u5F00\u7AD9\u70B9\u5185\u5BB9_api_v1_site_public_get': {
    parameters: {
      query?: never
      header?: {
        'if-none-match'?: string | null
        'if-modified-since'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__site__schemas__________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u7AD9\u70B9\u8FD0\u8425\u5185\u5BB9_api_v1_site_content_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__site__schemas__________4']
        }
      }
    }
  }
  '\u4FDD\u5B58\u7AD9\u70B9\u8FD0\u8425\u5185\u5BB9_api_v1_site_content_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__site__schemas__________4']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__site__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  list_feed_api_v1_feed_get: {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        category?: string | null
        tag?: string | null
        search?: string | null
        type?: 'all' | 'article' | 'moment'
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['PaginatedResponse']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  rss_feed_api_v1_rss_xml_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  atom_feed_api_v1_atom_xml_get: {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
    }
  }
  '\u5217\u51FA\u52A8\u6001_api_v1_moments_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['PaginatedResponse']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u5F00\u52A8\u6001_api_v1_moments_public__moment_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u70B9\u8D5E\u52A8\u6001_api_v1_moments__moment_id__like_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D6\u6D88\u70B9\u8D5E\u52A8\u6001_api_v1_moments__moment_id__like_delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8BB0\u5F55\u52A8\u6001\u6D4F\u89C8_api_v1_moments__moment_id__view_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________6']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8349\u7A3F_api_v1_moments_draft_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json':
            components['schemas']['app__modules__moments__schemas__________7'] | null
        }
      }
    }
  }
  '\u4FDD\u5B58\u8349\u7A3F_api_v1_moments_draft_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__moments__schemas__________1']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________7']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D1\u5E03\u52A8\u6001_api_v1_moments_publish_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__moments__schemas________1']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u52A8\u6001_api_v1_moments__moment_id__put': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__moments__schemas________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u52A8\u6001_api_v1_moments__moment_id__delete': {
    parameters: {
      query?: {
        permanent?: boolean
      }
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8BBE\u7F6E\u52A8\u6001\u7F6E\u9876_api_v1_moments__moment_id__pinned_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__moments__schemas__________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images_get': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________3'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4E0A\u4F20\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'multipart/form-data': components['schemas']['Body________api_v1_moments__moment_id__images_post']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u91CD\u6392\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images_order_patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__moments__schemas__________']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas__________3'][]
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u52A8\u6001\u56FE\u7247_api_v1_moments__moment_id__images__image_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
        image_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6211\u7684\u52A8\u6001_api_v1_moments_my_list_get': {
    parameters: {
      query?: {
        page?: number
        page_size?: number
        is_deleted?: boolean
        keyword?: string | null
        has_images?: boolean | null
        sort_by?:
          | (
              | 'published_at'
              | 'created_at'
              | 'last_edited_at'
              | 'updated_at'
              | 'deleted_at'
              | 'view_count'
              | 'like_count'
              | 'pinned'
              | 'content'
              | 'word_count'
              | 'image_count'
              | 'visibility'
            )
          | null
        sort_order?: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['PaginatedResponse']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u6062\u590D\u52A8\u6001_api_v1_moments__moment_id__restore_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        moment_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__moments__schemas______-Output']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u5F00\u97F3\u4E50\u914D\u7F6E_api_v1_music_public_config_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__music__schemas____________3']
        }
      }
    }
  }
  '\u83B7\u53D6\u516C\u5F00\u6B4C\u8BCD_api_v1_music_public_lyric__track_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        track_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8BFB\u53D6\u97F3\u4E50\u8BBE\u7F6E_api_v1_music_settings_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__music__schemas__________4']
        }
      }
    }
  }
  '\u66F4\u65B0\u97F3\u4E50\u8BBE\u7F6E_api_v1_music_settings_patch': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__music__schemas__________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__music__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u9884\u89C8\u5728\u7EBF\u6B4C\u5355_api_v1_music_preview_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__music__schemas____________2']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__music__schemas____________5']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u63A8\u9001\u8BB0\u5F55_api_v1_notifications_history_get': {
    parameters: {
      query?: {
        page?: number
        size?: number
        keyword?: string
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________8']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u63A8\u9001\u8BE6\u60C5_api_v1_notifications_history__record_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        record_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________9']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u91CD\u53D1\u63A8\u9001_api_v1_notifications_history__record_id__resend_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        record_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________10']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8BA2\u9605\u624B\u673A\u901A\u77E5_api_v1_notifications_phone_stream_get': {
    parameters: {
      query?: never
      header: {
        'X-Phone-Heartbeat-Max': number
        'last-event-id'?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u786E\u8BA4\u624B\u673A\u63A8\u9001_api_v1_notifications_phone_claim__ticket__post': {
    parameters: {
      query?: never
      header?: never
      path: {
        ticket: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u624B\u673A\u63A8\u9001\u8BBE\u7F6E_api_v1_notifications_phone_devices_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________12']
        }
      }
    }
  }
  '\u66F4\u65B0\u624B\u673A\u63A8\u9001\u8BBE\u7F6E_api_v1_notifications_phone_devices_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__notifications__schemas__________2']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u53CB\u94FE\u63A8\u9001\u6E20\u9053_api_v1_notifications_friend_link_channels_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__api__________']
        }
      }
    }
  }
  '\u4FDD\u5B58\u53CB\u94FE\u63A8\u9001\u6E20\u9053_api_v1_notifications_friend_link_channels_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__notifications__api__________']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__api__________']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________13'][]
        }
      }
    }
  }
  '\u65B0\u5EFA\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__notifications__schemas__________3']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________13']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u79FB\u9664\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels__channel_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        channel_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u7F16\u8F91\u63A8\u9001\u6E20\u9053_api_v1_notifications_channels__channel_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        channel_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__notifications__schemas__________4']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________13']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D1\u9001\u63A8\u9001\u6D4B\u8BD5_api_v1_notifications_channels__channel_id__test_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        channel_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________14'][]
        }
      }
    }
  }
  '\u65B0\u5EFA\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__notifications__schemas__________5']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u79FB\u9664\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens__token_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        token_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u7F16\u8F91\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens__token_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        token_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__notifications__schemas__________6']
      }
    }
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u91CD\u7F6E\u63A8\u9001\u4EE4\u724C_api_v1_notifications_tokens__token_id__reset_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        token_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D1\u9001\u63A8\u9001\u6D88\u606F_api_v1_notifications_send_post': {
    parameters: {
      query?: never
      header?: {
        authorization?: string | null
      }
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__notifications__schemas______-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__notifications__schemas__________10']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
    }
  }
  '\u8BFB\u53D6\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files__file_path__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_path: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u4FDD\u5B58\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files__file_path__put': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_path: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': {
          [key: string]: unknown
        }
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u811A\u672C\u6587\u4EF6_api_v1_scheduled_tasks_files__file_path__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        file_path: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5B89\u88C5Python\u4F9D\u8D56_api_v1_scheduled_tasks_dependencies_python_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': {
          [key: string]: unknown
        }
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5B89\u88C5Node\u4F9D\u8D56_api_v1_scheduled_tasks_dependencies_node_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': {
          [key: string]: unknown
        }
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u5168\u5C40\u53D8\u91CF_api_v1_scheduled_tasks_environment_global_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
    }
  }
  '\u4FDD\u5B58\u5168\u5C40\u53D8\u91CF_api_v1_scheduled_tasks_environment_global_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': {
          [key: string]: unknown
        }
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u8FD0\u884C\u65F6_api_v1_scheduled_tasks_runtimes_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
    }
  }
  '\u5217\u51FA\u4EFB\u52A1_api_v1_scheduled_tasks_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__scheduled_tasks__schemas________2'][]
        }
      }
    }
  }
  '\u521B\u5EFA\u4EFB\u52A1_api_v1_scheduled_tasks_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__scheduled_tasks__schemas______-Input']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__scheduled_tasks__schemas________2']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u4EFB\u52A1_api_v1_scheduled_tasks__task_id__put': {
    parameters: {
      query?: never
      header?: never
      path: {
        task_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__scheduled_tasks__schemas______-Input']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__scheduled_tasks__schemas________2']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u4EFB\u52A1_api_v1_scheduled_tasks__task_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        task_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u624B\u52A8\u6267\u884C_api_v1_scheduled_tasks__task_id__run_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        task_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      202: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__scheduled_tasks__schemas________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8FD0\u884C\u5386\u53F2_api_v1_scheduled_tasks_runs_history_get': {
    parameters: {
      query?: {
        task_id?: string | null
        page?: number
        page_size?: number
        keyword?: string | null
        trigger?: ('manual' | 'schedule') | null
        status?:
          | (
              | 'queued'
              | 'running'
              | 'success'
              | 'failed'
              | 'cancelled'
              | 'timed_out'
              | 'interrupted'
            )
          | null
        sort_by?:
          | 'task_name'
          | 'trigger'
          | 'status'
          | 'started_at'
          | 'finished_at'
          | 'exit_code'
          | 'created_at'
        sort_order?: 'asc' | 'desc'
      }
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': unknown
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u8FD0\u884C\u65E5\u5FD7_api_v1_scheduled_tasks_runs__run_id__get': {
    parameters: {
      query?: never
      header?: never
      path: {
        run_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__scheduled_tasks__schemas________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u53D6\u6D88\u8FD0\u884C_api_v1_scheduled_tasks_runs__run_id__cancel_post': {
    parameters: {
      query?: never
      header?: never
      path: {
        run_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__scheduled_tasks__schemas________3']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5217\u51FA\u6A2A\u5E45\u56FE\u7247_api_v1_banner_images_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': {
            [key: string]: string[]
          }
        }
      }
    }
  }
  '\u83B7\u53D6\u8D5E\u8D4F\u516C\u5F00\u6570\u636E_api_v1_sponsor_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__sponsor__schemas__________5']
        }
      }
    }
  }
  '\u66F4\u65B0\u8D5E\u8D4F\u8BBE\u7F6E_api_v1_sponsor_settings_put': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__sponsor__schemas__________1']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__sponsor__schemas__________6']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u83B7\u53D6\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records_get': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody?: never
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__sponsor__schemas__________4'][]
        }
      }
    }
  }
  '\u521B\u5EFA\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records_post': {
    parameters: {
      query?: never
      header?: never
      path?: never
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__sponsor__schemas__________2']
      }
    }
    responses: {
      201: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__sponsor__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u5220\u9664\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records__record_id__delete': {
    parameters: {
      query?: never
      header?: never
      path: {
        record_id: string
      }
      cookie?: never
    }
    requestBody?: never
    responses: {
      204: {
        headers: {
          [name: string]: unknown
        }
        content?: never
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
  '\u66F4\u65B0\u6253\u8D4F\u8BB0\u5F55_api_v1_sponsor_records__record_id__patch': {
    parameters: {
      query?: never
      header?: never
      path: {
        record_id: string
      }
      cookie?: never
    }
    requestBody: {
      content: {
        'application/json': components['schemas']['app__modules__sponsor__schemas__________3']
      }
    }
    responses: {
      200: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['app__modules__sponsor__schemas__________4']
        }
      }
      422: {
        headers: {
          [name: string]: unknown
        }
        content: {
          'application/json': components['schemas']['HTTPValidationError']
        }
      }
    }
  }
}
