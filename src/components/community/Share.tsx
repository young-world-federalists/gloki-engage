import React, { useRef } from 'react';
import { Copy, Download } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import styles from './Share.module.scss';
import { useAppSelector } from '../../store/hooks';
import { useT } from '../../i18n';
import { ErrorState } from '../shared';

import { inviteLink } from '../../utils/inviteMessage';
import { useInvitation } from '../../hooks/useInvitation';

interface ShareProps {
  communityId: string;
  /** Makes an invitation and copies it (the community page's own action). */
  onCopy: () => void;
}

const Share: React.FC<ShareProps> = ({ communityId, onCopy }) => {
  const qrSectionRef = useRef<HTMLDivElement>(null);
  const t = useT();
  const name = useAppSelector((state) => state.communities.communityProperties[communityId]?.name) ?? '';
  
  // Get community contract info from Redux
  const { contracts } = useAppSelector(state => state.user);
  const { publicKey, serverUrl } = useAppSelector(state => state.user);
  const by = useAppSelector((state) => state.user.digitalAgentProfile?.displayName?.trim().split(/\s+/)[0] ?? '');
  const communityContract = contracts.find((c) => c.id === communityId);
  // The joiner joins through the sharer: their node and agent.
  const server = serverUrl || '';
  const agent = publicKey || '';
  const contract = communityContract?.id || '';

  // The link as a picture anyone may see holds no key: a person who scans it at a members-only
  // community is let in by a member. The copied invitation is made for one person (onCopy).
  const { shown, picture, lookAgain } = useInvitation(communityId, !!publicKey);
  const link = inviteLink({ server, agent, contract, name, by, ...shown });

  const handleDownloadQR = () => {
    if (!qrSectionRef.current) {
      console.error('QR section ref not found');
      return;
    }

    // Get the QR SVG element
    const qrSvgElement = qrSectionRef.current.querySelector('svg');
    if (!qrSvgElement) {
      console.error('QR SVG not found');
      return;
    }

    // Get the QR SVG content
    const qrSvgContent = new XMLSerializer().serializeToString(qrSvgElement);
    
    // Create canvas and draw everything manually with proper rounded corners
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    const scale = 2; // Higher resolution
    canvas.width = 264 * scale; // Reduced width (300 - 36 = 264)
    canvas.height = 300 * scale; // Keep height the same
    
    if (ctx) {
      // Scale the context
      ctx.scale(scale, scale);
      
      // Helper function to draw rounded rectangle
      const drawRoundedRect = (x: number, y: number, width: number, height: number, radius: number, fillColor: string, strokeColor?: string, strokeWidth?: number) => {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + width - radius, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
        ctx.lineTo(x + width, y + height - radius);
        ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        ctx.lineTo(x + radius, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
        
        if (fillColor) {
          ctx.fillStyle = fillColor;
          ctx.fill();
        }
        
        if (strokeColor && strokeWidth) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = strokeWidth;
          ctx.stroke();
        }
      };
      
      // Canvas/SVG literals — cannot reference SCSS tokens at draw time. Keep in sync
      // with variables.scss: #3b82f6=$primary, #1d4ed8≈$primary-dark, #f8fafc=$gray-50,
      // #1f2937=$gray-800, #6b7280=$gray-600, #e5e7eb=$gray-200.
      // Draw white background with rounded corners (reduced width)
      drawRoundedRect(0, 0, 264, 300, 12, '#ffffff');
      
      // Draw title (smaller font, closer to frame)
      ctx.fillStyle = '#1f2937';
      ctx.font = '500 16px system-ui, Avenir, Helvetica, Arial, sans-serif'; // Smaller font
      ctx.textAlign = 'center';
      ctx.fillText(name || t('share.qrTitle', 'QR code for this community'), 132, 25, 248); // Centered in 264px width, closer to top
      
      // Draw QR code container background - frame only around QR code (keep same size)
      const qrSize = 200; // QR code size (keep same)
      const framePadding = 14; // Keep same padding
      const frameSize = qrSize + (framePadding * 2); // Frame size = QR size + padding on both sides
      const frameX = (264 - frameSize) / 2; // Center the frame in reduced width image
      const frameY = 40; // Closer to title
      
      // Draw white background for QR code area
      drawRoundedRect(frameX, frameY, frameSize, frameSize, 8, '#ffffff');
      
      // Convert QR SVG to image and draw it
      const qrSvgBlob = new Blob([qrSvgContent], { type: 'image/svg+xml;charset=utf-8' });
      const qrSvgUrl = URL.createObjectURL(qrSvgBlob);
      const qrImg = new Image();
      
      qrImg.onload = () => {
        // Draw the QR code image (centered in frame with smaller padding)
        ctx.drawImage(qrImg, frameX + framePadding, frameY + framePadding, qrSize, qrSize);
        
        // Draw rounded border frame around the QR code only (smaller frame)
        drawRoundedRect(frameX, frameY, frameSize, frameSize, 8, 'transparent', '#e5e7eb', 2);
        
        // Draw description text (smaller font, closer to frame)
        ctx.fillStyle = '#6b7280';
        ctx.font = '12px system-ui, Avenir, Helvetica, Arial, sans-serif'; // Smaller font
        ctx.textAlign = 'center';
        ctx.fillText(t('share.qrHint', 'Scan this QR code to join the community'), 132, frameY + frameSize + 20, 248); // Centered in 264px width
        
        // Create download link
        const link = document.createElement('a');
        link.download = `community-${communityId.substring(0, 8)}-qr.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        
        // Clean up
        URL.revokeObjectURL(qrSvgUrl);
      };
      
      qrImg.src = qrSvgUrl;
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>{t('share.title', 'Invite people')}</h2>
        <p>{t('share.lead', 'Show this QR code or send the invitation.')}</p>
      </div>

      <div className={styles.content}>
        {picture === 'ready' ? (
          <>
            <div className={styles.qrSection} ref={qrSectionRef}>
              <h3>{t('share.qrTitle', 'QR code for this community')}</h3>
              <div className={styles.qrCodeContainer}>
                <QRCodeSVG
                  value={link}
                  size={320}
                  level="M"
                  // The quiet zone a scanner needs (4 modules), drawn by the code itself,
                  // so it is also in the picture that is downloaded.
                  marginSize={4}
                  className={styles.qrCode}
                />
              </div>
              <p className={styles.qrDescription}>
                {t('share.qrHint', 'Scan this QR code to join the community')}
              </p>
            </div>

            <div className={styles.communityInfoSection}>
              <h3>{t('join.credentialsLabel', 'Invitation text')}</h3>
              <div className={styles.communityDetails}>
                <pre className={styles.scrollXNoWrap}>
                  {link}
                </pre>
              </div>
            </div>
          </>
        ) : (
          <div className={styles.qrSection}>
            <h3>{t('share.qrTitle', 'QR code for this community')}</h3>
            {picture === 'looking' ? (
              <p role="status">{t('common.loading', 'Loading…')}</p>
            ) : (
              <ErrorState compact title={t('share.qrMissing', 'The QR code could not be made.')} onRetry={() => void lookAgain()} />
            )}
          </div>
        )}

        <div className={styles.actionsSection}>
          <div className={styles.actionButtons}>
            <button onClick={onCopy} className={styles.actionButton}>
              <Copy size={20} />
              {t('share.copy', 'Copy the invitation')}
            </button>
            {picture === 'ready' && (
              <button onClick={handleDownloadQR} className={styles.actionButton}>
                <Download size={20} />
                {t('share.download', 'Download the QR code')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Share; 