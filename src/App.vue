<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
onLaunch(() => {
  console.log('[人生意义寻找器] launch')
})
</script>
<style>
page {
  background: #f7faf8;
  color: #2c3a32;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Helvetica Neue', sans-serif;
}
</style>

<!-- #ifdef H5 -->
<style>
/* H5 桌面预览：手机宽度容器（约 390px 居中）；真机 / 窄屏不受影响 */
@media screen and (min-width: 600px) {
  html,
  body {
    background: #e6ece8;
  }
  body {
    --phone-w: 390px;
  }
  #app,
  uni-app {
    max-width: var(--phone-w);
    margin: 0 auto;
    box-shadow: 0 0 28px rgba(30, 60, 45, 0.12);
  }
}
</style>
<!-- #endif -->
