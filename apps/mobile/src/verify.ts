import { NativeModules } from 'react-native'
import type { AuthCapabilities, AuthCaptchaProof } from '../../../packages/domain/src/auth/types'
import { request } from './cloud'

export async function verify(base: string): Promise<AuthCaptchaProof> {
  const { captcha } = await request<AuthCapabilities>(base, '/auth/capabilities')
  if (!captcha) return {}
  if (!NativeModules.NestPhone) throw Error('请使用 Android 原生版完成人机验证')
  const providers = {
    turnstile: [
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
      "turnstile.ready(()=>turnstile.render('#widget',{sitekey:cfg.site_key,callback:done,'error-callback':()=>done('')}))",
    ],
    tencent: [
      'https://turing.captcha.qcloud.com/TCaptcha.js',
      "new TencentCaptcha(cfg.app_id,r=>done(r.ret===0?r.ticket:'',r.randstr)).show()",
    ],
    aliyun: [
      'https://o.alicdn.com/captcha-frontend/aliyunCaptcha.js',
      "initAliyunCaptcha({SceneId:cfg.scene_id,prefix:cfg.prefix,mode:'popup',element:'#widget',button:'#start',region:'cn',captchaVerifyCallback:p=>{done(p);return Promise.resolve({captchaResult:true,bizResult:true})}});document.querySelector('#start').hidden=false",
    ],
  }
  const [src, init] = providers[captcha.provider]
  const html = `<!doctype html><html lang="zh"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="text-align:center;padding-top:15vh"><h3>请完成人机验证</h3><div id="widget"></div><button id="start" hidden style="padding:14px">开始验证</button>
 <script>const cfg=${JSON.stringify(captcha).replaceAll('<', '\\u003c')};function done(t,r){location.href='nestverify://result?token='+encodeURIComponent(t||'')+'&rand='+encodeURIComponent(r||'')}</script>
 <script src="${src}" onerror="done('')"></script><script>try{${init}}catch(e){done('')}</script></body></html>`
  return NativeModules.NestPhone.verify(new URL(base).origin + '/', html)
}
