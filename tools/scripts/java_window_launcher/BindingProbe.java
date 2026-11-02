import javax.swing.*;
public class BindingProbe {
    public static void main(String[] args) {
        SwingUtilities.invokeLater(() -> {
            JFrame frame = new JFrame("Java 窗口绑定验证");
            JLabel label = new JLabel("Java 已在原生应用进程内运行", SwingConstants.CENTER);
            JButton button = new JButton("验证点击");
            button.addActionListener(event -> label.setText("点击已生效，图形控制验证通过"));
            frame.add(label, java.awt.BorderLayout.CENTER);
            frame.add(button, java.awt.BorderLayout.SOUTH);
            frame.setSize(560, 200);
            frame.setDefaultCloseOperation(JFrame.DISPOSE_ON_CLOSE);
            frame.setVisible(true);
        });
    }
}
