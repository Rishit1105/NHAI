// Where the submission's reports and videos are published. The two reports have their own files; the videos open the team's shared Drive folder until they have theirs.
export const DRIVE = 'https://drive.google.com/drive/folders/1Ds0BeqgV07-2MqsySzqOQggeg36V9z6r?usp=sharing'

export const MEDIA = [
  { key: 'project', title: 'Project report', hi: 'परियोजना रिपोर्ट', about: 'Problem, solution, integration, feasibility, impact and team', href: 'https://drive.google.com/file/d/1VqBpMDgv3eJIztymCrY6od0nt2ALQteW/view?usp=sharing', pdf: '/api/submission/project-report', kind: 'report' },
  { key: 'technical', title: 'Technical report', hi: 'तकनीकी रिपोर्ट', about: 'Architecture, all 55 rules, data model, interfaces and measurements', href: 'https://drive.google.com/file/d/1Wox4-uLBjA79EKzazKtc6VLRnk1jNcti/view?usp=sharing', pdf: '/api/submission/technical-report', kind: 'report' },
  { key: 'solution-video', title: 'Solution video', hi: 'समाधान वीडियो', about: 'The problem and how PRAMAAN solves it', href: DRIVE, kind: 'video' },
  { key: 'prototype-video', title: 'Full prototype video', hi: 'पूरा प्रोटोटाइप वीडियो', about: 'Every screen of the working prototype', href: DRIVE, kind: 'video' },
] as const
