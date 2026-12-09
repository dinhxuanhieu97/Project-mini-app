import { fieldLabels } from './forms';
import { issueText } from './issues';

describe('Tên ô trong thông báo lỗi', () => {
  it('dùng tên ô của đúng loại nội dung, kể cả ô tên và danh mục', () => {
    expect(issueText({ path: ['data', 'price'], message: 'Phải là số' }, fieldLabels('service'))).toBe('Giá bán (đ): Phải là số');
    expect(issueText({ path: ['title'], message: 'Chưa nhập' }, fieldLabels('product'))).toBe('Tên sản phẩm: Chưa nhập');
    expect(issueText({ path: ['parentId'], message: 'Không hợp lệ' }, fieldLabels('category'))).toBe('Nằm trong danh mục: Không hợp lệ');
  });

  it('mục trong danh sách được đánh số từ 1', () => {
    expect(issueText({ path: ['recipients', 1], message: 'Email không hợp lệ' })).toBe('Email nhận số 2: Email không hợp lệ');
    expect(issueText({ path: ['staff', 0, 'name'], message: 'Nhập tên nhân viên' })).toBe('Nhân viên số 1: Nhập tên nhân viên');
  });

  it('không biết tên ô thì không hiện đường dẫn kỹ thuật', () => {
    expect(issueText({ path: ['pages', 0, 'blocks'], message: 'Khối bị trùng' })).toBe('Khối bị trùng');
    expect(issueText({ path: [], message: 'Dữ liệu không hợp lệ' })).toBe('Dữ liệu không hợp lệ');
  });
});
