import 'react-native-url-polyfill/auto'
import { registerRootComponent } from 'expo'
import { registerGlobals } from 'react-native-webrtc'
import App from './App'

// 让文件直传引擎可以直接使用 RTCPeerConnection 等标准 WebRTC 全局对象。
registerGlobals()
registerRootComponent(App)
