import { defineConfig, mergeConfig } from 'vite'
import appConfig from '../vite.config'

export default defineConfig(mergeConfig(appConfig,{envDir:false}))
