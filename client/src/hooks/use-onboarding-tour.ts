import { useCallback, useEffect, useRef } from 'react';
import { driver } from 'driver.js';
import type { DriveStep, Driver } from 'driver.js';
import 'driver.js/dist/driver.css';

const ONBOARDING_DONE_KEY = 'it-onboarding-done';
const AUTO_PLAY_DELAY_MS = 600;
/** 与侧栏 hidden md:flex 的 md 断点一致（768px） */
const MOBILE_QUERY = '(max-width: 767px)';

const WELCOME_STEP: DriveStep = {
  popover: {
    title: '欢迎使用 IT 需求管理系统',
    description: '约 40 秒了解如何提交需求、跟进进度。点击「下一步」开始。',
  },
};

const DASHBOARD_STEPS: DriveStep[] = [
  {
    element: "[data-tour='in-progress']",
    popover: {
      title: '进行中的需求',
      description: '你提交或参与的需求按审批中、评估中、执行中、验收中分组，随时看到每条走到了哪一步。',
    },
  },
  {
    element: "[data-tour='overview-stats']",
    popover: {
      title: '我的需求动态',
      description: '被驳回、已验收完成的需求一目了然，待验收的需求在上面「进行中」面板的验收中小节跟进。',
    },
  },
  {
    element: "[data-tour='my-todos']",
    popover: {
      title: '我的待办',
      description: '需要你处理的审批、验收任务都集中在这里。',
    },
  },
  {
    element: "[data-tour='recent-demands']",
    popover: {
      title: '最近提交',
      description: '点击任意需求，查看评估结论与执行安排。',
    },
  },
];

const DESKTOP_STEPS: DriveStep[] = [
  WELCOME_STEP,
  {
    element: "[data-tour='sidebar-nav']",
    popover: {
      title: '左侧导航',
      description: '概览、我的需求、甘特图、我的审批，点击随时切换。',
      side: 'right',
    },
  },
  {
    element: "[data-tour='sidebar-primary']",
    popover: {
      title: '提交需求',
      description: '一切从这里开始：填写标题、部门、分类与期望日期，提交后自动进入审批。',
      side: 'right',
    },
  },
  ...DASHBOARD_STEPS,
  {
    popover: {
      title: '准备好了',
      description: '点击侧栏「提交需求」按钮，开始你的第一次提交。',
    },
  },
];

const MOBILE_STEPS: DriveStep[] = [
  WELCOME_STEP,
  {
    element: "[data-tour='mobile-nav']",
    popover: {
      title: '顶部导航',
      description: '概览、我的需求、甘特图、我的审批，左右滑动随时切换。',
      side: 'bottom',
    },
  },
  {
    element: "[data-tour='mobile-primary']",
    popover: {
      title: '提交需求',
      description: '一切从这里开始：填写标题、部门、分类与期望日期，提交后自动进入审批。',
      side: 'bottom',
    },
  },
  ...DASHBOARD_STEPS,
  {
    popover: {
      title: '准备好了',
      description: '点击顶部「提交需求」按钮，开始你的第一次提交。',
    },
  },
];

const markDone = (): void => {
  window.localStorage.setItem(ONBOARDING_DONE_KEY, '1');
};

export const useOnboardingTour = (): { startTour: () => void } => {
  const driverRef = useRef<Driver | null>(null);

  const startTour = useCallback((): void => {
    driverRef.current?.destroy();
    const driverObj: Driver = driver({
      popoverClass: 'it-tour-popover',
      showProgress: true,
      progressText: '{{current}} / {{total}}',
      nextBtnText: '下一步',
      prevBtnText: '上一步',
      doneBtnText: '开始使用',
      closeBtnLabel: '跳过引导',
      steps: window.matchMedia(MOBILE_QUERY).matches ? MOBILE_STEPS : DESKTOP_STEPS,
      onDestroyed: () => {
        markDone();
        driverRef.current = null;
      },
    });
    driverRef.current = driverObj;
    driverObj.drive();
  }, []);

  useEffect(() => {
    if (window.localStorage.getItem(ONBOARDING_DONE_KEY) === '1') return;
    if (navigator.webdriver) return;
    const timer = window.setTimeout(() => startTour(), AUTO_PLAY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [startTour]);

  useEffect(() => {
    return () => {
      driverRef.current?.destroy();
    };
  }, []);

  return { startTour };
};
