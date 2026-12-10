/*! fitlog · store.js —— localStorage 持久化 */
(function (global) {
  'use strict';

  var KEY = 'fitlog.v1';
  var Core = global.FitCore;

  var Store = {
    state: null,
    available: true,

    /* 读取（并兼容旧数据） */
    load: function () {
      var raw = null;
      try {
        raw = global.localStorage.getItem(KEY);
      } catch (e) {
        this.available = false;
      }
      if (!raw) {
        this.state = Core.normalizeState(Core.defaultState());
        return this.state;
      }
      try {
        this.state = Core.normalizeState(JSON.parse(raw));
      } catch (e) {
        try { global.localStorage.setItem('fitlog.broken.' + Date.now(), raw); } catch (err) { /* ignore */ }
        this.state = Core.normalizeState(Core.defaultState());
      }
      return this.state;
    },

    /* 写入 */
    save: function () {
      if (!this.available) return false;
      try {
        global.localStorage.setItem(KEY, JSON.stringify(this.state));
        return true;
      } catch (e) {
        this.available = false;
        return false;
      }
    },

    /* 请求持久化存储，降低被系统清理的概率 */
    requestPersistence: function () {
      try {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      } catch (e) { /* ignore */ }
    },

    sizeBytes: function () {
      try { return JSON.stringify(this.state).length * 2; } catch (e) { return 0; }
    },

    reset: function (silent) {
      this.state = Core.normalizeState(Core.defaultState());
      if (!silent) this.save();
      return this.state;
    },

    /* 导出：带应用标识与时间的完整备份 */
    exportPayload: function () {
      return {
        app: 'fitlog',
        schema: '1',
        exportedAt: new Date().toISOString(),
        summary: {
          sessions: (this.state.history || []).length,
          bodyRecords: (this.state.body || []).length
        },
        data: this.state
      };
    },

    /* 导入：接受带包装的备份或裸 state */
    importPayload: function (obj) {
      var data = null;
      if (obj && obj.app === 'fitlog' && obj.data) data = obj.data;
      else if (obj && (obj.plans || obj.history || obj.body || obj.settings)) data = obj;
      if (!data || typeof data !== 'object') throw new Error('这不是 fitlog 的备份文件');
      if (!data.plans && !data.history && !data.body) throw new Error('备份文件里没有可识别的数据');
      this.state = Core.normalizeState(data);
      this.save();
      return this.state;
    },

    markBackup: function () {
      this.state.meta.lastBackupAt = new Date().toISOString();
      this.save();
    }
  };

  global.FitStore = Store;
})(typeof window !== 'undefined' ? window : globalThis);
